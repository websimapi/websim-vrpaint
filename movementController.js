import * as THREE from 'three';

export class MovementController {
    constructor(renderer) {
        this.renderer = renderer;
        this.moveSpeed = 3.0; // units per second
        this.rotateSpeed = 1.5; // radians per second
        this.smoothFactor = 0.1;
        
        // Movement state
        this.velocity = new THREE.Vector3();
        this.targetVelocity = new THREE.Vector3();
        this.rotationVelocity = 0;
        this.targetRotationVelocity = 0;
        
        // Hand movement state - now supports both hands
        this.handMovementActive = {
            left: false,
            right: false
        };
        this.handMovementStartPosition = {
            left: new THREE.Vector3(),
            right: new THREE.Vector3()
        };
        this.handMovementReference = {
            left: new THREE.Vector3(),
            right: new THREE.Vector3()
        };

        // Track which hands are holding objects
        this.handsHoldingObjects = {
            left: false,
            right: false
        };
        
        // Controller movement state
        this.controllerMovement = {
            left: { x: 0, y: 0 },
            right: { x: 0, y: 0 }
        };
        
        this.setupEventListeners();
        console.log('MovementController initialized');
    }
    
    setupEventListeners() {
        // Listen for thumbstick input
        document.addEventListener('debugInput', (event) => {
            const detail = event.detail;
            if (detail.type === 'thumbstick') {
                this.handleThumbstickMovement(detail.handedness, detail.x, detail.y, detail.magnitude);
            }
        });
        
        // Listen for hand pinch events for movement - but only if not holding objects
        document.addEventListener('handPinch', (event) => {
            const detail = event.detail;
            // Only start hand movement if not holding an object
            if (!this.handsHoldingObjects[detail.handedness]) {
                this.startHandMovement(detail.handedness, detail.position);
            } else {
                console.log(`${detail.handedness} hand pinch ignored - hand is holding an object`);
            }
        });
        
        document.addEventListener('handPinchEnd', (event) => {
            const detail = event.detail;
            this.endHandMovement(detail.handedness);
        });

        // Listen for grab/release events to track object holding
        document.addEventListener('controllerGrab', (event) => {
            const detail = event.detail;
            this.handsHoldingObjects[detail.handedness] = true;
            console.log(`${detail.handedness} hand now holding object - movement disabled`);
            
            // Stop movement if this hand was moving
            this.endHandMovement(detail.handedness);
        });

        document.addEventListener('controllerRelease', (event) => {
            const detail = event.detail;
            this.handsHoldingObjects[detail.handedness] = false;
            console.log(`${detail.handedness} hand released object - movement re-enabled`);
        });
    }
    
    handleThumbstickMovement(handedness, x, y, magnitude) {
        if (magnitude < 0.1) {
            this.controllerMovement[handedness] = { x: 0, y: 0 };
            return;
        }
        
        this.controllerMovement[handedness] = { x, y };
        
        // Left controller: movement, Right controller: rotation
        if (handedness === 'left') {
            // Forward/backward movement based on Y axis
            this.targetVelocity.z = -y * this.moveSpeed;
            // Strafe left/right based on X axis
            this.targetVelocity.x = x * this.moveSpeed;
        } else if (handedness === 'right') {
            // Rotation based on X axis
            this.targetRotationVelocity = -x * this.rotateSpeed;
            // Up/down movement based on Y axis
            this.targetVelocity.y = y * this.moveSpeed;
        }
        
        console.log(`Movement input - ${handedness}: forward/back: ${y.toFixed(2)}, strafe: ${x.toFixed(2)}`);
    }
    
    startHandMovement(handedness, position) {
        // Double-check that hand is not holding an object
        if (this.handsHoldingObjects[handedness]) {
            console.log(`Cannot start hand movement for ${handedness} - hand is holding an object`);
            return;
        }

        if (!this.handMovementActive[handedness]) {
            this.handMovementActive[handedness] = true;
            this.handMovementStartPosition[handedness].copy(position);
            this.handMovementReference[handedness].copy(position);
            console.log(`Hand movement started with ${handedness} hand`);
        }
    }
    
    endHandMovement(handedness) {
        if (this.handMovementActive[handedness]) {
            this.handMovementActive[handedness] = false;
            // Only reset velocity if no hands are active
            if (!this.handMovementActive.left && !this.handMovementActive.right) {
                this.targetVelocity.set(0, 0, 0);
            }
            console.log(`${handedness} hand movement ended`);
        }
    }
    
    updateHandMovement(handedness, handPosition) {
        // Don't allow movement if hand is holding an object
        if (this.handsHoldingObjects[handedness]) {
            this.endHandMovement(handedness);
            return;
        }

        if (!this.handMovementActive[handedness] || !handPosition) return;
        
        // Calculate movement delta from reference position
        const delta = new THREE.Vector3().subVectors(handPosition, this.handMovementReference[handedness]);
        
        // Apply movement based on hand displacement with higher sensitivity and fixed inversion
        const sensitivity = 5.0; // Increased from 2.0
        const handVelocity = new THREE.Vector3(
            delta.x * sensitivity * this.moveSpeed,
            delta.y * sensitivity * this.moveSpeed,
            delta.z * sensitivity * this.moveSpeed // Removed negative sign to fix inversion
        );
        
        // Add this hand's contribution to target velocity
        this.targetVelocity.add(handVelocity);
        
        // Update reference position for smooth continuous movement
        this.handMovementReference[handedness].lerp(handPosition, 0.1);
    }
    
    update(deltaTime, handTracker) {
        // Reset target velocity for hand movement
        const anyHandActive = this.handMovementActive.left || this.handMovementActive.right;
        if (anyHandActive) {
            this.targetVelocity.set(0, 0, 0); // Reset before accumulating hand movements
        }
        
        // Update hand movement for both hands if active
        if (this.handMovementActive.left) {
            const leftHandPosition = handTracker.getLastPinchPosition('left');
            this.updateHandMovement('left', leftHandPosition);
        }
        
        if (this.handMovementActive.right) {
            const rightHandPosition = handTracker.getLastPinchPosition('right');
            this.updateHandMovement('right', rightHandPosition);
        }
        
        // Check if no controller input is active
        const leftMagnitude = Math.sqrt(
            this.controllerMovement.left.x ** 2 + this.controllerMovement.left.y ** 2
        );
        const rightMagnitude = Math.sqrt(
            this.controllerMovement.right.x ** 2 + this.controllerMovement.right.y ** 2
        );
        
        // Reset target velocities if no input
        if (leftMagnitude < 0.1 && !anyHandActive) {
            this.targetVelocity.x = 0;
            this.targetVelocity.z = 0;
        }
        if (rightMagnitude < 0.1) {
            this.targetRotationVelocity = 0;
            this.targetVelocity.y = 0;
        }
        
        // Smooth velocity transitions
        this.velocity.lerp(this.targetVelocity, this.smoothFactor);
        this.rotationVelocity = THREE.MathUtils.lerp(
            this.rotationVelocity, 
            this.targetRotationVelocity, 
            this.smoothFactor
        );
        
        // Apply movement if there's significant velocity
        if (this.velocity.length() > 0.01 || Math.abs(this.rotationVelocity) > 0.01) {
            this.applyMovement(deltaTime);
        }
    }
    
    applyMovement(deltaTime) {
        const session = this.renderer.xr.getSession();
        if (!session) return;
        
        const referenceSpace = this.renderer.xr.getReferenceSpace();
        if (!referenceSpace) return;
        
        try {
            // Get current transform
            const transform = new XRRigidTransform(
                {
                    x: this.velocity.x * deltaTime,
                    y: this.velocity.y * deltaTime,
                    z: this.velocity.z * deltaTime,
                    w: 1
                },
                {
                    x: 0,
                    y: Math.sin(this.rotationVelocity * deltaTime * 0.5),
                    z: 0,
                    w: Math.cos(this.rotationVelocity * deltaTime * 0.5)
                }
            );
            
            // Apply the transform to create new reference space
            const newReferenceSpace = referenceSpace.getOffsetReferenceSpace(transform);
            this.renderer.xr.setReferenceSpace(newReferenceSpace);
            
            // Log movement for debugging
            if (this.velocity.length() > 0.1 || Math.abs(this.rotationVelocity) > 0.1) {
                console.log('Movement applied:', {
                    velocity: {
                        x: this.velocity.x.toFixed(2),
                        y: this.velocity.y.toFixed(2),
                        z: this.velocity.z.toFixed(2)
                    },
                    rotation: this.rotationVelocity.toFixed(2),
                    handActive: this.handMovementActive
                });
            }
            
        } catch (error) {
            console.error('Error applying movement:', error);
        }
    }
    
    // Reset movement state
    reset() {
        this.velocity.set(0, 0, 0);
        this.targetVelocity.set(0, 0, 0);
        this.rotationVelocity = 0;
        this.targetRotationVelocity = 0;
        this.handMovementActive.left = false;
        this.handMovementActive.right = false;
        this.controllerMovement.left = { x: 0, y: 0 };
        this.controllerMovement.right = { x: 0, y: 0 };
    }
    
    // Get current movement state for debugging
    getMovementState() {
        return {
            velocity: this.velocity.toArray(),
            targetVelocity: this.targetVelocity.toArray(),
            rotationVelocity: this.rotationVelocity,
            handMovementActive: this.handMovementActive,
            handsHoldingObjects: this.handsHoldingObjects,
            controllerInput: {
                left: this.controllerMovement.left,
                right: this.controllerMovement.right
            }
        };
    }
}