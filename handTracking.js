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
        
        // Wall climbing detection
        this.climbSurfaces = new Map(); // Active climbing surfaces for each hand
        this.wallDetectionRadius = 0.4; // Distance to detect walls for climbing
        this.raycaster = new THREE.Raycaster();
        this.movementController = null; // Will be set externally
    }
    
    // Set movement controller reference for collision detection
    setMovementController(movementController) {
        this.movementController = movementController;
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
            // Start grab - check for climbable surfaces first
            const climbableSurface = this.findNearestClimbableSurface(handCenter);
            
            if (climbableSurface) {
                this.startWallClimbing(handedness, handCenter, climbableSurface);
            } else {
                // Start air/object grab for general movement
                this.startGorillaTagGrab(handedness, handCenter, { type: 'air', position: handCenter.clone() });
            }
        } else if (!isGrabbing && wasGrabbing) {
            // End grab - apply momentum from movement
            this.endGorillaTagGrab(handedness);
        } else if (isGrabbing && wasGrabbing) {
            // Continue grab - update movement forces
            this.updateGorillaTagGrab(handedness, handCenter);
        }
        
        this.grabStates.set(handedness, isGrabbing);
    }
    
    findNearestClimbableSurface(handPosition) {
        if (!this.movementController) return null;
        
        const climbableObjects = this.movementController.climbableObjects || [];
        let nearestSurface = null;
        let nearestDistance = this.wallDetectionRadius;
        
        climbableObjects.forEach(object => {
            // For walls and climbable surfaces
            if (object.userData && (object.userData.climbable || object.userData.type === 'wall' || object.userData.type === 'hold')) {
                let distance;
                
                // Calculate distance to surface
                if (object.geometry && object.geometry.type === 'BoxGeometry') {
                    // For box geometries, find distance to closest face
                    const box = new THREE.Box3().setFromObject(object);
                    const closestPoint = box.clampPoint(handPosition, new THREE.Vector3());
                    distance = handPosition.distanceTo(closestPoint);
                } else {
                    // For other geometries, use center distance
                    distance = handPosition.distanceTo(object.position);
                }
                
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestSurface = object;
                }
            }
        });
        
        return nearestSurface;
    }
    
    startWallClimbing(handedness, handPosition, surface) {
        this.grabPositions.set(handedness, handPosition.clone());
        this.climbSurfaces.set(handedness, surface);
        this.climbGrabbed.set(handedness, true);
        this.swingForces.set(handedness, new THREE.Vector3());
        
        console.log(`${handedness} hand started wall climbing on:`, surface.userData?.type || 'wall');
        
        // Dispatch climb start event
        document.dispatchEvent(new CustomEvent('handClimbStart', {
            detail: { 
                handedness, 
                position: handPosition.clone(),
                surface: surface,
                timestamp: Date.now()
            }
        }));
    }

    updateWallClimbing(handedness, currentHandPosition) {
        const grabStartPos = this.grabPositions.get(handedness);
        const surface = this.climbSurfaces.get(handedness);
        
        if (!grabStartPos || !surface) return;
        
        // Calculate movement delta since grab started
        const handMovement = new THREE.Vector3().subVectors(currentHandPosition, grabStartPos);
        
        // For climbing, apply stronger opposite force, especially for upward movement
        const climbForce = handMovement.clone().multiplyScalar(-1.0);
        
        // Boost upward climbing when hand moves down
        if (handMovement.y < 0) { // Hand moving down
            climbForce.y *= 2.0; // Double the upward force
        }
        
        // Scale all climbing forces
        climbForce.multiplyScalar(15.0); // Higher multiplier for climbing
        
        this.swingForces.set(handedness, climbForce);
        
        console.log(`${handedness} wall climbing:`, {
            handMovement: handMovement.toArray().map(v => v.toFixed(3)),
            climbForce: climbForce.toArray().map(v => v.toFixed(3)),
            surface: surface.userData?.type || 'unknown'
        });
        
        // Dispatch climb update
        document.dispatchEvent(new CustomEvent('gorillaClimbUpdate', {
            detail: { 
                handedness, 
                position: currentHandPosition.clone(),
                force: climbForce.clone(),
                handMovement: handMovement.clone(),
                surface: surface,
                timestamp: Date.now()
            }
        }));
    }
    
    endWallClimbing(handedness) {
        const surface = this.climbSurfaces.get(handedness);
        const climbForce = this.swingForces.get(handedness);
        const velocity = this.grabVelocities.get(handedness) || new THREE.Vector3();
        
        if (surface && climbForce) {
            // Apply climbing momentum with enhanced release force
            let momentum = climbForce.clone().multiplyScalar(1.2);
            momentum.add(velocity.clone().multiplyScalar(4.0)); // Higher velocity boost for climb release
            
            console.log(`${handedness} hand released wall climb with momentum:`, momentum);
            
            document.dispatchEvent(new CustomEvent('climbRelease', {
                detail: { 
                    handedness, 
                    momentum: momentum.clone(),
                    isClimbing: true,
                    surface: surface,
                    timestamp: Date.now()
                }
            }));
        }
        
        // Dispatch climb end event
        document.dispatchEvent(new CustomEvent('handClimbEnd', {
            detail: { 
                handedness,
                surface: surface,
                timestamp: Date.now()
            }
        }));
        
        // Clean up climb state
        this.climbSurfaces.delete(handedness);
        this.climbGrabbed.delete(handedness);
        this.grabPositions.delete(handedness);
        this.grabObjects.delete(handedness);
        this.swingForces.delete(handedness);
    }

    findNearestGrabbable(handPosition, interactiveObjects) {
        const grabRadius = 0.8; // Increased grab radius for easier interaction
        let nearest = null;
        let nearestDistance = grabRadius;
        
        // Check interactive objects
        interactiveObjects.objects.forEach(obj => {
            const distance = handPosition.distanceTo(obj.position);
            if (distance < nearestDistance) {
                nearest = { type: 'object', object: obj, distance };
                nearestDistance = distance;
            }
        });
        
        // Check for floor/walls for climbing (simplified - check Y position)
        if (handPosition.y < 2.5 && handPosition.y > -0.5) {
            const floorDistance = Math.abs(handPosition.y);
            if (floorDistance < nearestDistance) {
                nearest = { type: 'surface', position: handPosition.clone(), distance: floorDistance };
                nearestDistance = floorDistance;
            }
        }
        
        return nearest;
    }

    startGorillaTagGrab(handedness, handPosition, grabbable) {
        this.grabPositions.set(handedness, handPosition.clone());
        this.grabObjects.set(handedness, grabbable);
        this.swingForces.set(handedness, new THREE.Vector3());
        
        console.log(`${handedness} hand started grab at position:`, handPosition.toArray());
        
        // Dispatch grab start event
        document.dispatchEvent(new CustomEvent('gorillaGrabStart', {
            detail: { 
                handedness, 
                position: handPosition.clone(),
                timestamp: Date.now()
            }
        }));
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
        
        if (!grabStartPos || !grabbable) return;
        
        // Calculate how much the hand has moved since grab started
        const handMovement = new THREE.Vector3().subVectors(currentHandPosition, grabStartPos);
        
        // Apply force in OPPOSITE direction to hand movement (key fix!)
        // If hand moves down, player should move up. If hand moves right, player moves left.
        const pullForce = handMovement.clone().multiplyScalar(-1.0);
        
        // Scale the force appropriately
        const forceMultiplier = this.isClimbing(handedness) ? 12.0 : 8.0;
        pullForce.multiplyScalar(forceMultiplier);
        
        this.swingForces.set(handedness, pullForce);
        
        console.log(`${handedness} hand movement:`, {
            handDelta: handMovement.toArray().map(v => v.toFixed(3)),
            pullForce: pullForce.toArray().map(v => v.toFixed(3)),
            isClimbing: this.isClimbing(handedness)
        });
        
        // Dispatch movement update
        document.dispatchEvent(new CustomEvent('gorillaGrabUpdate', {
            detail: { 
                handedness, 
                force: pullForce.clone(),
                handMovement: handMovement.clone(),
                position: currentHandPosition.clone(),
                timestamp: Date.now()
            }
        }));
    }

    endGorillaTagGrab(handedness) {
        const grabbable = this.grabObjects.get(handedness);
        const pullForce = this.swingForces.get(handedness);
        const velocity = this.grabVelocities.get(handedness) || new THREE.Vector3();
        
        if (grabbable && pullForce) {
            // Apply final momentum based on the pull force and hand velocity
            let momentum = pullForce.clone().multiplyScalar(0.3); // Reduce for final release
            momentum.add(velocity.clone().multiplyScalar(-2.0)); // Opposite of hand velocity
            
            console.log(`${handedness} hand released with momentum:`, momentum.toArray().map(v => v.toFixed(3)));
            
            document.dispatchEvent(new CustomEvent('gorillaGrabRelease', {
                detail: { 
                    handedness, 
                    momentum: momentum.clone(),
                    isClimbing: this.isClimbing(handedness),
                    timestamp: Date.now()
                }
            }));
        }
        
        // Clean up grab state
        this.grabPositions.delete(handedness);
        this.grabObjects.delete(handedness);
        this.swingForces.delete(handedness);
        if (this.climbSurfaces.has(handedness)) {
            this.endWallClimbing(handedness);
        }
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

    isClimbing(handedness) {
        return this.climbSurfaces.has(handedness);
    }
    
    getClimbingSurface(handedness) {
        return this.climbSurfaces.get(handedness);
    }
    
    getAllClimbingSurfaces() {
        return Array.from(this.climbSurfaces.values());
    }
}