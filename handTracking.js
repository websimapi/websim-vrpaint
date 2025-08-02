import * as THREE from 'three';

export class HandTracking {
    constructor() {
        this.pinchStates = new Map(); // Track pinch state for each hand
        this.pinchThreshold = 0.03; // Distance threshold for pinch detection
    }

    update(frame, xr, interactiveObjects) {
        const session = xr.getSession();
        if (!session) return;

        for (const inputSource of session.inputSources) {
            if (inputSource.hand) {
                this.processHandInput(inputSource, frame, xr, interactiveObjects);
            }
        }
    }

    processHandInput(inputSource, frame, xr, interactiveObjects) {
        const hand = inputSource.hand;
        const handedness = inputSource.handedness;
        
        // Get joint poses
        const indexTip = hand.get('index-finger-tip');
        const thumbTip = hand.get('thumb-tip');
        const wrist = hand.get('wrist');

        if (indexTip && thumbTip && wrist) {
            const refSpace = xr.getReferenceSpace();
            const indexPose = frame.getJointPose(indexTip, refSpace);
            const thumbPose = frame.getJointPose(thumbTip, refSpace);
            const wristPose = frame.getJointPose(wrist, refSpace);

            if (indexPose && thumbPose && wristPose) {
                this.detectPinchGesture(
                    handedness, 
                    indexPose, 
                    thumbPose, 
                    wristPose,
                    interactiveObjects
                );
                
                this.detectPointingGesture(handedness, indexPose, wristPose);
            }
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

        if (isPinching && !wasPinching) {
            // Pinch started
            console.log(`${handedness} hand pinch started`);
            
            // Calculate pinch position (midpoint between fingers)
            const pinchPosition = new THREE.Vector3(
                (indexPos.x + thumbPos.x) / 2,
                (indexPos.y + thumbPos.y) / 2,
                (indexPos.z + thumbPos.z) / 2
            );
            
            // Trigger interaction with nearby objects
            interactiveObjects.onPinchInteraction(pinchPosition);
            
        } else if (!isPinching && wasPinching) {
            // Pinch ended
            console.log(`${handedness} hand pinch ended`);
        }

        // Update pinch state
        this.pinchStates.set(handedness, isPinching);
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

    isPinching(handedness) {
        return this.pinchStates.get(handedness) || false;
    }

    getPinchStrength(indexPose, thumbPose) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        const dx = indexPos.x - thumbPos.x;
        const dy = indexPos.y - thumbPos.y;
        const dz = indexPos.z - thumbPos.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        
        // Return normalized pinch strength (0 = not pinching, 1 = full pinch)
        return Math.max(0, 1 - (distance / this.pinchThreshold));
    }
}

