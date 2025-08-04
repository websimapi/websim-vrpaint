import * as THREE from 'three';

export class HandTracking {
    constructor() {
        this.pinchStates = new Map(); // Track pinch state for each hand
        this.pinchThreshold = 0.04; // Distance threshold for pinch detection
        this.lastPinchPositions = new Map(); // Store last pinch positions
        this.pinchStartTime = new Map(); // Track when pinch started
        this.minPinchDuration = 100; // Minimum pinch duration in ms
        
        // Hand tracking data for multiplayer - increased frequency
        this.handJointData = new Map(); // Store joint positions for each hand
        this.lastHandUpdate = new Map(); // Per-hand update tracking instead of global
        this.handUpdateInterval = 16; // Update every 16ms (~60fps, was 30ms)
        
        // Input source tracking
        this.lastHandSourceCheck = 0;
        this.handSourceCheckInterval = 2000; // Check every 2 seconds
    }

    update(frame, xr, interactiveObjects) {
        const session = xr.getSession();
        if (!session) return;

        const timestamp = Date.now();
        
        // Periodically check for hand tracking availability
        if (timestamp - this.lastHandSourceCheck > this.handSourceCheckInterval) {
            this.checkHandTrackingAvailability(session, timestamp);
            this.lastHandSourceCheck = timestamp;
        }

        // Only proceed if we have input sources
        if (!session.inputSources || session.inputSources.length === 0) {
            return;
        }

        let handSourcesFound = 0;
        for (const inputSource of session.inputSources) {
            if (inputSource.hand) {
                handSourcesFound++;
                try {
                    this.processHandInput(inputSource, frame, xr, interactiveObjects);
                } catch (error) {
                    console.error(`[${timestamp}] Error processing hand input for ${inputSource.handedness}:`, error);
                }
            }
        }
        
        // Log if no hand sources are found periodically
        if (handSourcesFound === 0 && timestamp % 5000 < 50) {
            console.log(`[${timestamp}] No hand tracking sources available`);
        }
    }

    checkHandTrackingAvailability(session, timestamp) {
        const handSources = Array.from(session.inputSources).filter(source => source.hand);
        const controllerSources = Array.from(session.inputSources).filter(source => source.gamepad);
        
        console.log(`[${timestamp}] Hand tracking availability check:`, {
            totalInputSources: session.inputSources.length,
            handSources: handSources.length,
            controllerSources: controllerSources.length,
            handDetails: handSources.map(source => ({
                handedness: source.handedness,
                targetRayMode: source.targetRayMode
            }))
        });
        
        if (handSources.length === 0 && controllerSources.length === 0) {
            console.log(`[${timestamp}] WARNING: No input sources available. This may indicate a permission or initialization issue.`);
        }
    }

    processHandInput(inputSource, frame, xr, interactiveObjects) {
        const hand = inputSource.hand;
        const handedness = inputSource.handedness;
        
        // Get joint poses - now including middle finger for slider interaction
        const indexTip = hand.get('index-finger-tip');
        const middleTip = hand.get('middle-finger-tip');
        const thumbTip = hand.get('thumb-tip');
        const wrist = hand.get('wrist');
        const indexProximal = hand.get('index-finger-phalanx-proximal');

        if (indexTip && thumbTip && wrist) {
            const refSpace = xr.getReferenceSpace();
            const indexPose = frame.getJointPose(indexTip, refSpace);
            const middlePose = middleTip ? frame.getJointPose(middleTip, refSpace) : null;
            const thumbPose = frame.getJointPose(thumbTip, refSpace);
            const wristPose = frame.getJointPose(wrist, refSpace);
            const indexProximalPose = indexProximal ? frame.getJointPose(indexProximal, refSpace) : null;

            if (indexPose && thumbPose && wristPose) {
                this.detectPinchGesture(
                    handedness, 
                    indexPose, 
                    thumbPose, 
                    wristPose,
                    interactiveObjects
                );
                
                this.detectPointingGesture(handedness, indexPose, wristPose);
                
                // Enhanced grab detection
                this.detectGrabGesture(handedness, indexPose, thumbPose, indexProximalPose, interactiveObjects);
                
                // Enhanced finger touch detection - now includes both index and middle finger
                const indexTipPosition = new THREE.Vector3(indexPose.transform.position.x, indexPose.transform.position.y, indexPose.transform.position.z);
                this.detectFingerTouch(handedness, indexTipPosition, interactiveObjects, 'index');
                
                // Add middle finger touch detection for slider interaction
                if (middlePose) {
                    const middleTipPosition = new THREE.Vector3(middlePose.transform.position.x, middlePose.transform.position.y, middlePose.transform.position.z);
                    this.detectFingerTouch(handedness, middleTipPosition, interactiveObjects, 'middle');
                }
                
                // Collect hand tracking data for multiplayer
                this.collectHandTrackingData(hand, handedness, frame, xr);
            }
        }
    }
    
    collectHandTrackingData(hand, handedness, frame, xr) {
        const now = Date.now();
        const lastUpdate = this.lastHandUpdate.get(handedness) || 0;
        if (now - lastUpdate < this.handUpdateInterval) return;
        
        const refSpace = xr.getReferenceSpace();
        
        // Expanded joint collection for better hand visualization
        const jointNames = [
            'wrist',
            'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
            'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
            'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
            'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
            'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'
        ];
        
        const jointData = {};
        let validJointCount = 0;
        
        jointNames.forEach(jointName => {
            const joint = hand.get(jointName);
            if (joint) {
                const pose = frame.getJointPose(joint, refSpace);
                if (pose) {
                    jointData[jointName] = {
                        position: {
                            x: pose.transform.position.x,
                            y: pose.transform.position.y,
                            z: pose.transform.position.z
                        },
                        rotation: {
                            x: pose.transform.orientation.x,
                            y: pose.transform.orientation.y,
                            z: pose.transform.orientation.z,
                            w: pose.transform.orientation.w
                        }
                    };
                    validJointCount++;
                }
            }
        });
        
        // Send if we have at least 2 joints (even more permissive)
        if (validJointCount >= 2) {
            this.handJointData.set(handedness, jointData);
            
            console.log(`[HAND TRACKING] Collecting ${handedness} hand data: ${validJointCount} joints at ${now}`);
            
            // Dispatch hand tracking data event for multiplayer
            document.dispatchEvent(new CustomEvent('handTrackingData', {
                detail: {
                    handedness,
                    joints: jointData,
                    timestamp: now,
                    validJointCount
                }
            }));
            
            this.lastHandUpdate.set(handedness, now);
        } else {
            console.log(`[HAND TRACKING] Insufficient joints for ${handedness}: ${validJointCount}/2 minimum`);
        }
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

        // Add finger touch detection for color selection (but not during slider interaction)
        const indexTipPosition = new THREE.Vector3(indexPos.x, indexPos.y, indexPos.z);
        
        // Check if slider is active before processing other finger touches
        const isSliderActive = this.isSliderActiveForHand(handedness);
        if (!isSliderActive) {
            this.detectFingerTouch(handedness, indexTipPosition, interactiveObjects);
        }

        if (isPinching && !wasPinching) {
            // Pinch started
            this.pinchStartTime.set(handedness, currentTime);
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            console.log(`${handedness} hand pinch started at distance: ${distance.toFixed(4)}`);
            
            // Dispatch pinch start event (for object interaction only)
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
            
            const pinchPosition = this.lastPinchPositions.get(handedness) || new THREE.Vector3();

            // Always dispatch pinch end, and include duration for tap detection
            document.dispatchEvent(new CustomEvent('handPinchEnd', {
                detail: { 
                    handedness,
                    position: pinchPosition.clone(),
                    duration: pinchDuration,
                    timestamp: currentTime
                }
            }));
            
            this.pinchStartTime.delete(handedness);
            
        } else if (isPinching && wasPinching) {
            // Pinch continuing - update position
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            // Only trigger continuous interaction if not interacting with slider
            if (!isSliderActive) {
                interactiveObjects.onPinchInteraction(pinchPosition, handedness);
            }
        }

        // Update pinch state
        this.pinchStates.set(handedness, isPinching);
    }

    isSliderActiveForHand(handedness) {
        // Check if the palette manager has an active slider interaction for this hand
        if (window.paletteManager && typeof window.paletteManager.isSliderActive === 'function') {
            return window.paletteManager.isSliderActive(handedness);
        }
        return false;
    }

    detectFingerTouch(handedness, fingerTipPosition, interactiveObjects, fingerType = 'index') {
        // Check if finger tip is touching a color swatch or slider (now works for both index and middle finger)
        interactiveObjects.checkFingerTouchColorSelection(handedness, fingerTipPosition);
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

    getLastPinchPosition(handedness) {
        return this.lastPinchPositions.get(handedness);
    }
}