import * as THREE from 'three';

export class HandTracking {
    constructor() {
        this.pinchStates = new Map(); // Track pinch state for each hand
        this.pinchThreshold = 0.04; // Distance threshold for pinch detection
        this.lastPinchPositions = new Map(); // Store last pinch positions
        this.pinchStartTime = new Map(); // Track when pinch started
        this.minPinchDuration = 100; // Minimum pinch duration in ms
        
        // Gorilla Tag style grab mechanics
        this.grabStates = new Map(); // Track grab state for each hand
        this.grabPositions = new Map(); // World positions when grab started
        this.grabVelocities = new Map(); // Track hand velocities for momentum
        this.lastHandPositions = new Map(); // For velocity calculation
        this.grabObjects = new Map(); // Objects being grabbed
        this.swingForces = new Map(); // Forces applied during swinging
        this.climbGrabbed = new Map(); // Whether hand is grabbing for climbing
        
        // Collision detection for grabbing
        this.raycaster = new THREE.Raycaster();
        this.maxGrabDistance = 0.8; // Maximum distance to grab objects
    }

    update(frame, xr, interactiveObjects) {
        const session = xr.getSession();
        if (!session) return;

        for (const inputSource of session.inputSources) {
            if (inputSource.hand) {
                this.processHandInput(inputSource, frame, xr, interactiveObjects);
            }
        }
        
        // Update hand velocities for momentum calculation
        this.updateHandVelocities();
    }

    processHandInput(inputSource, frame, xr, interactiveObjects) {
        const hand = inputSource.hand;
        const handedness = inputSource.handedness;
        
        // Get joint poses
        const indexTip = hand.get('index-finger-tip');
        const thumbTip = hand.get('thumb-tip');
        const wrist = hand.get('wrist');
        const indexProximal = hand.get('index-finger-phalanx-proximal');

        if (indexTip && thumbTip && wrist) {
            const refSpace = xr.getReferenceSpace();
            const indexPose = frame.getJointPose(indexTip, refSpace);
            const thumbPose = frame.getJointPose(thumbTip, refSpace);
            const wristPose = frame.getJointPose(wrist, refSpace);
            const indexProximalPose = indexProximal ? frame.getJointPose(indexProximal, refSpace) : null;

            if (indexPose && thumbPose && wristPose) {
                // Calculate hand center position for grab mechanics
                const handCenter = new THREE.Vector3(
                    (indexPose.transform.position.x + thumbPose.transform.position.x + wristPose.transform.position.x) / 3,
                    (indexPose.transform.position.y + thumbPose.transform.position.y + wristPose.transform.position.y) / 3,
                    (indexPose.transform.position.z + thumbPose.transform.position.z + wristPose.transform.position.z) / 3
                );
                
                // Store hand position for velocity calculation
                const lastPos = this.lastHandPositions.get(handedness);
                if (lastPos) {
                    const velocity = new THREE.Vector3().subVectors(handCenter, lastPos);
                    this.grabVelocities.set(handedness, velocity);
                }
                this.lastHandPositions.set(handedness, handCenter.clone());
                
                this.detectPinchGesture(
                    handedness, 
                    indexPose, 
                    thumbPose, 
                    wristPose,
                    interactiveObjects
                );
                
                // Enhanced grab detection for Gorilla Tag style movement
                this.detectGorillaTagGrab(handedness, handCenter, indexPose, thumbPose, wristPose, interactiveObjects);
                
                this.detectPointingGesture(handedness, indexPose, wristPose);
                
                // Enhanced grab detection
                this.detectGrabGesture(handedness, indexPose, thumbPose, indexProximalPose, interactiveObjects);
            }
        }
    }

    detectGorillaTagGrab(handedness, handCenter, indexPose, thumbPose, wristPose, interactiveObjects) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        // Calculate grab strength based on finger positions
        const grabDistance = Math.sqrt(
            Math.pow(indexPos.x - thumbPos.x, 2) +
            Math.pow(indexPos.y - thumbPos.y, 2) +
            Math.pow(indexPos.z - thumbPos.z, 2)
        );
        
        const isGrabbing = grabDistance < this.pinchThreshold * 1.5;
        const wasGrabbing = this.grabStates.get(handedness) || false;
        
        if (isGrabbing && !wasGrabbing) {
            // Start grab - find nearest grabbable surface or object
            const nearestGrabbable = this.findNearestGrabbable(handCenter, interactiveObjects);
            
            if (nearestGrabbable) {
                this.startGorillaTagGrab(handedness, handCenter, nearestGrabbable);
            } else {
                // Grab empty space for push-off movement
                this.startAirGrab(handedness, handCenter);
            }
        } else if (!isGrabbing && wasGrabbing) {
            // End grab - apply momentum from swing/climb
            this.endGorillaTagGrab(handedness);
        } else if (isGrabbing && wasGrabbing) {
            // Continue grab - update swing/climb forces
            this.updateGorillaTagGrab(handedness, handCenter);
        }
        
        this.grabStates.set(handedness, isGrabbing);
    }

    findNearestGrabbable(handPosition, interactiveObjects) {
        const grabRadius = 0.6; // Reduced from 0.8 for more precise grabbing
        let nearest = null;
        let nearestDistance = grabRadius;
        
        // Check interactive objects with better validation
        interactiveObjects.objects.forEach(obj => {
            // Only consider objects that are actually swingable/climbable
            if (!obj.userData.swingable && !obj.userData.climbable) return;
            
            const distance = handPosition.distanceTo(obj.position);
            if (distance < nearestDistance) {
                // Use raycasting to ensure clear line of sight to object
                this.raycaster.set(handPosition, obj.position.clone().sub(handPosition).normalize());
                const intersects = this.raycaster.intersectObject(obj);
                
                if (intersects.length > 0) {
                    nearest = { type: 'object', object: obj, distance, point: intersects[0].point };
                    nearestDistance = distance;
                }
            }
        });
        
        // Check for climbable scene geometry
        const scene = interactiveObjects.scene;
        if (scene) {
            // Cast rays in multiple directions to find climbable surfaces
            const directions = [
                new THREE.Vector3(0, 0, 1),   // Forward
                new THREE.Vector3(0, 0, -1),  // Backward
                new THREE.Vector3(1, 0, 0),   // Right
                new THREE.Vector3(-1, 0, 0),  // Left
                new THREE.Vector3(0, -1, 0)   // Down
            ];
            
            for (let direction of directions) {
                this.raycaster.set(handPosition, direction);
                const intersects = this.raycaster.intersectObjects(scene.children, true);
                
                for (let intersect of intersects) {
                    const obj = intersect.object;
                    const distance = intersect.distance;
                    
                    // Check if object is marked as climbable and within range
                    if (distance < nearestDistance && distance < grabRadius && 
                        (obj.userData.climbable || obj.userData.type === 'wall' || 
                         obj.userData.type === 'hold' || obj.userData.type === 'platform')) {
                        
                        nearest = { 
                            type: 'surface', 
                            object: obj,
                            point: intersect.point,
                            normal: intersect.face?.normal || new THREE.Vector3(0, 1, 0),
                            distance 
                        };
                        nearestDistance = distance;
                    }
                }
            }
        }
        
        // Check for floor/ground within reasonable reach (for push-off)
        if (handPosition.y > -0.5 && handPosition.y < 2.0) {
            const floorDistance = Math.abs(handPosition.y - 0); // Assuming ground at y=0
            if (floorDistance < nearestDistance && floorDistance < grabRadius * 0.7) {
                nearest = { 
                    type: 'surface', 
                    position: new THREE.Vector3(handPosition.x, 0, handPosition.z), 
                    distance: floorDistance 
                };
            }
        }
        
        return nearest;
    }

    startGorillaTagGrab(handedness, handPosition, grabbable) {
        this.grabPositions.set(handedness, handPosition.clone());
        this.grabObjects.set(handedness, grabbable);
        this.swingForces.set(handedness, new THREE.Vector3());
        
        if (grabbable.type === 'object') {
            console.log(`${handedness} hand grabbed ${grabbable.object.userData.type || 'object'} for swinging`);
            
            // Dispatch swing start event with enhanced data
            document.dispatchEvent(new CustomEvent('swingStart', {
                detail: { 
                    handedness, 
                    position: handPosition.clone(),
                    object: grabbable.object,
                    grabPoint: grabbable.point || grabbable.object.position,
                    timestamp: Date.now()
                }
            }));
        } else if (grabbable.type === 'surface') {
            console.log(`${handedness} hand grabbed surface for climbing`);
            this.climbGrabbed.set(handedness, true);
            
            // Dispatch climb start event
            document.dispatchEvent(new CustomEvent('climbStart', {
                detail: { 
                    handedness, 
                    position: handPosition.clone(),
                    surface: grabbable.object,
                    grabPoint: grabbable.point || grabbable.position,
                    normal: grabbable.normal,
                    timestamp: Date.now()
                }
            }));
        }
    }

    startAirGrab(handedness, handPosition) {
        this.grabPositions.set(handedness, handPosition.clone());
        this.grabObjects.set(handedness, { type: 'air' });
        this.swingForces.set(handedness, new THREE.Vector3());
        
        console.log(`${handedness} hand grabbed air for push-off movement`);
        
        // Dispatch air grab event for push-off mechanics
        document.dispatchEvent(new CustomEvent('airGrab', {
            detail: { 
                handedness, 
                position: handPosition.clone(),
                timestamp: Date.now()
            }
        }));
    }

    updateGorillaTagGrab(handedness, currentHandPosition) {
        const grabStartPos = this.grabPositions.get(handedness);
        const grabbable = this.grabObjects.get(handedness);
        const velocity = this.grabVelocities.get(handedness) || new THREE.Vector3();
        
        if (!grabStartPos || !grabbable) return;
        
        // Validate grab is still possible (hand hasn't moved too far from grab point)
        let grabPoint = grabStartPos;
        if (grabbable.point) {
            grabPoint = grabbable.point;
        } else if (grabbable.object) {
            grabPoint = grabbable.object.position;
        } else if (grabbable.position) {
            grabPoint = grabbable.position;
        }
        
        const distanceFromGrabPoint = currentHandPosition.distanceTo(grabPoint);
        if (distanceFromGrabPoint > this.maxGrabDistance) {
            // Hand moved too far, end grab
            console.log(`${handedness} hand moved too far from grab point, ending grab`);
            this.endGorillaTagGrab(handedness);
            return;
        }
        
        // Calculate movement delta since grab started
        const movementDelta = new THREE.Vector3().subVectors(currentHandPosition, grabStartPos);
        
        if (grabbable.type === 'object') {
            // Swinging mechanics - calculate swing force based on hand movement
            const swingForce = new THREE.Vector3()
                .copy(movementDelta)
                .multiplyScalar(-6.0) // Reduced from -8.0 for better control
                .add(velocity.clone().multiplyScalar(1.5)); // Reduced velocity component
            
            this.swingForces.set(handedness, swingForce);
            
            // Dispatch swing update with validation
            document.dispatchEvent(new CustomEvent('swingUpdate', {
                detail: { 
                    handedness, 
                    force: swingForce.clone(),
                    position: currentHandPosition.clone(),
                    object: grabbable.object,
                    distanceFromGrab: distanceFromGrabPoint,
                    timestamp: Date.now()
                }
            }));
            
        } else if (grabbable.type === 'surface') {
            // Climbing mechanics with surface validation
            const climbForce = new THREE.Vector3()
                .copy(movementDelta)
                .multiplyScalar(-4.0) // Reduced from -6.0 for better climbing control
                .add(velocity.clone().multiplyScalar(1.0));
            
            // Limit climbing force based on surface normal if available
            if (grabbable.normal) {
                // Project force along surface normal for more realistic climbing
                const normalForce = climbForce.clone().projectOnVector(grabbable.normal);
                climbForce.sub(normalForce.multiplyScalar(0.5)); // Reduce force perpendicular to surface
            }
            
            this.swingForces.set(handedness, climbForce);
            
            // Dispatch climb/push update
            document.dispatchEvent(new CustomEvent('climbUpdate', {
                detail: { 
                    handedness, 
                    force: climbForce.clone(),
                    position: currentHandPosition.clone(),
                    surface: grabbable.object,
                    isClimbing: true,
                    distanceFromGrab: distanceFromGrabPoint,
                    timestamp: Date.now()
                }
            }));
        }
    }

    endGorillaTagGrab(handedness) {
        const grabbable = this.grabObjects.get(handedness);
        const swingForce = this.swingForces.get(handedness);
        const velocity = this.grabVelocities.get(handedness) || new THREE.Vector3();
        
        if (grabbable && swingForce) {
            // Apply momentum based on grab type
            let momentum = swingForce.clone();
            
            if (grabbable.type === 'object') {
                // Swing release - add velocity boost
                momentum.add(velocity.clone().multiplyScalar(3.0));
                console.log(`${handedness} hand released swing with momentum:`, momentum);
                
                document.dispatchEvent(new CustomEvent('swingRelease', {
                    detail: { 
                        handedness, 
                        momentum: momentum.clone(),
                        timestamp: Date.now()
                    }
                }));
            } else {
                // Climb/push release
                momentum.add(velocity.clone().multiplyScalar(2.0));
                console.log(`${handedness} hand released climb/push with momentum:`, momentum);
                
                document.dispatchEvent(new CustomEvent('climbRelease', {
                    detail: { 
                        handedness, 
                        momentum: momentum.clone(),
                        isClimbing: grabbable.type === 'surface',
                        timestamp: Date.now()
                    }
                }));
            }
        }
        
        // Clean up grab state
        this.grabPositions.delete(handedness);
        this.grabObjects.delete(handedness);
        this.swingForces.delete(handedness);
        this.climbGrabbed.delete(handedness);
    }

    updateHandVelocities() {
        // Smooth velocity calculation over time
        this.grabVelocities.forEach((velocity, handedness) => {
            // Apply some dampening to smooth out jittery movements
            velocity.multiplyScalar(0.9);
        });
    }

    detectPinchGesture(handedness, indexPose, thumbPose, wristPose, interactiveObjects) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        // Calculate distance between fingertips
        const dx = indexPos.x - thumbPos.x;
        const dy = indexPos.y - thumbPos.y;
        const dz = indexPos.z - thumbPos.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const wasPinching = this.pinchStates.get(handedness) || false;
        const isPinching = distance < this.pinchThreshold;
        const currentTime = Date.now();

        // Calculate pinch position (midpoint between fingers)
        const pinchPosition = new THREE.Vector3(
            (indexPos.x + thumbPos.x) / 2,
            (indexPos.y + thumbPos.y) / 2,
            (indexPos.z + thumbPos.z) / 2
        );

        if (isPinching && !wasPinching) {
            // Pinch started
            this.pinchStartTime.set(handedness, currentTime);
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            console.log(`${handedness} hand pinch started at distance: ${distance.toFixed(4)}`);
            
            // Special handling for left hand movement
            if (handedness === 'left') {
                console.log(`Left hand pinch detected for movement at position:`, pinchPosition);
            }
            
            // Dispatch pinch start event
            document.dispatchEvent(new CustomEvent('handPinch', {
                detail: { 
                    handedness, 
                    position: pinchPosition.clone(),
                    strength: this.getPinchStrength(indexPose, thumbPose),
                    timestamp: currentTime
                }
            }));
            
        } else if (!isPinching && wasPinching) {
            // Pinch ended - check duration
            const pinchStartTime = this.pinchStartTime.get(handedness) || currentTime;
            const pinchDuration = currentTime - pinchStartTime;
            
            console.log(`${handedness} hand pinch ended after ${pinchDuration}ms`);
            
            // Only trigger release if pinch was held for minimum duration
            if (pinchDuration >= this.minPinchDuration) {
                document.dispatchEvent(new CustomEvent('handPinchEnd', {
                    detail: { 
                        handedness,
                        duration: pinchDuration,
                        timestamp: currentTime
                    }
                }));
            }
            
            this.pinchStartTime.delete(handedness);
            
        } else if (isPinching && wasPinching) {
            // Pinch continuing - update position
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            // Trigger continuous interaction
            interactiveObjects.onPinchInteraction(pinchPosition, handedness);
        }

        // Update pinch state
        this.pinchStates.set(handedness, isPinching);
    }

    detectGrabGesture(handedness, indexPose, thumbPose, indexProximalPose, interactiveObjects) {
        // Enhanced grab detection using multiple finger joints
        if (!indexProximalPose) return;

        const indexTip = indexPose.transform.position;
        const thumbTip = thumbPose.transform.position;
        const indexProximal = indexProximalPose.transform.position;

        // Calculate finger curl (how bent the index finger is)
        const fingerLength = Math.sqrt(
            Math.pow(indexTip.x - indexProximal.x, 2) +
            Math.pow(indexTip.y - indexProximal.y, 2) +
            Math.pow(indexTip.z - indexProximal.z, 2)
        );

        // Calculate pinch distance
        const pinchDistance = Math.sqrt(
            Math.pow(indexTip.x - thumbTip.x, 2) +
            Math.pow(indexTip.y - thumbTip.y, 2) +
            Math.pow(indexTip.z - thumbTip.z, 2)
        );

        // Grab is detected when fingers are close together and finger is curled
        const isGrabbing = pinchDistance < this.pinchThreshold * 1.5 && fingerLength < 0.08;
        const wasGrabbing = this.pinchStates.get(`${handedness}_grab`) || false;

        if (isGrabbing && !wasGrabbing) {
            console.log(`${handedness} hand grab gesture detected`);
            // Could add additional grab-specific logic here
        }

        this.pinchStates.set(`${handedness}_grab`, isGrabbing);
    }

    detectPointingGesture(handedness, indexPose, wristPose) {
        const indexPos = indexPose.transform.position;
        const wristPos = wristPose.transform.position;

        // Calculate pointing direction
        const direction = new THREE.Vector3(
            indexPos.x - wristPos.x,
            indexPos.y - wristPos.y,
            indexPos.z - wristPos.z
        ).normalize();

        // You can use this direction vector for pointing interactions
        // For example, to highlight objects the user is pointing at
        
        // Only log when pointing significantly in a direction
        if (direction.length() > 0.5) {
            // console.log(`${handedness} hand pointing direction:`, direction);
        }
    }

    getPinchStrength(indexPose, thumbPose) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        const dx = indexPos.x - thumbPos.x;
        const dy = indexPos.y - thumbPos.y;
        const dz = indexPos.z - thumbPos.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        
        // Return normalized pinch strength (0 = not pinching, 1 = full pinch)
        return Math.max(0, Math.min(1, 1 - (distance / this.pinchThreshold)));
    }

    isPinching(handedness) {
        return this.pinchStates.get(handedness) || false;
    }

    isGrabbing(handedness) {
        return this.grabStates.get(handedness) || false;
    }

    getGrabForce(handedness) {
        return this.swingForces.get(handedness) || new THREE.Vector3();
    }

    getLastPinchPosition(handedness) {
        return this.lastPinchPositions.get(handedness);
    }
}