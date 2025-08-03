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
        
        // Hand movement state
        this.handMovementActive = false;
        this.handMovementStartPosition = new THREE.Vector3();
        this.handMovementReference = new THREE.Vector3();
        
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
        
        // Listen for hand pinch events for movement
        document.addEventListener('handPinch', (event) => {
            const detail = event.detail;
            this.startHandMovement(detail.handedness, detail.position);
        });
        
        document.addEventListener('handPinchEnd', (event) => {
            const detail = event.detail;
            this.endHandMovement(detail.handedness);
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
        if (handedness === 'left' && !this.handMovementActive) {
            this.handMovementActive = true;
            this.handMovementStartPosition.copy(position);
            this.handMovementReference.copy(position);
            console.log('Hand movement started with left hand');
        }
    }
    
    endHandMovement(handedness) {
        if (handedness === 'left' && this.handMovementActive) {
            this.handMovementActive = false;
            this.targetVelocity.set(0, 0, 0);
            console.log('Hand movement ended');
        }
    }
    
    updateHandMovement(leftHandPosition) {
        if (!this.handMovementActive || !leftHandPosition) return;
        
        // Calculate movement delta from reference position
        const delta = new THREE.Vector3().subVectors(leftHandPosition, this.handMovementReference);
        
        // Apply movement based on hand displacement
        const sensitivity = 2.0;
        this.targetVelocity.set(
            delta.x * sensitivity * this.moveSpeed,
            delta.y * sensitivity * this.moveSpeed,
            delta.z * sensitivity * this.moveSpeed  // Fixed: removed negation to fix inversion
        );
        
        // Update reference position for smooth continuous movement
        this.handMovementReference.lerp(leftHandPosition, 0.1);
    }
    
    update(deltaTime, handTracker) {
        // Update hand movement if active
        if (this.handMovementActive) {
            const leftHandPosition = handTracker.getLastPinchPosition('left');
            this.updateHandMovement(leftHandPosition);
        }
        
        // Check if no controller input is active
        const leftMagnitude = Math.sqrt(
            this.controllerMovement.left.x ** 2 + this.controllerMovement.left.y ** 2
        );
        const rightMagnitude = Math.sqrt(
            this.controllerMovement.right.x ** 2 + this.controllerMovement.right.y ** 2
        );
        
        // Reset target velocities if no input
        if (leftMagnitude < 0.1 && !this.handMovementActive) {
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
        
        // Apply movement only if there's significant velocity (reduce flickering)
        const minMovementThreshold = 0.05;
        const minRotationThreshold = 0.02;
        if (this.velocity.length() > minMovementThreshold || Math.abs(this.rotationVelocity) > minRotationThreshold) {
            this.applyMovement(deltaTime);
        }
    }
    
    applyMovement(deltaTime) {
        const session = this.renderer.xr.getSession();
        if (!session) return;
        
        const referenceSpace = this.renderer.xr.getReferenceSpace();
        if (!referenceSpace) return;
        
        try {
            // Calculate movement with better smoothing to reduce flickering
            const smoothedVelocity = new THREE.Vector3().copy(this.velocity).multiplyScalar(deltaTime);
            const smoothedRotation = this.rotationVelocity * deltaTime * 0.5;
            
            // Only apply movement if it's significant enough to prevent micro-flickering
            if (smoothedVelocity.length() < 0.001 && Math.abs(smoothedRotation) < 0.001) {
                return;
            }
            
            // Get current transform
            const transform = new XRRigidTransform(
                {
                    x: smoothedVelocity.x,
                    y: smoothedVelocity.y,
                    z: smoothedVelocity.z,
                    w: 1
                },
                {
                    x: 0,
                    y: Math.sin(smoothedRotation),
                    z: 0,
                    w: Math.cos(smoothedRotation)
                }
            );
            
            // Apply the transform to create new reference space
            const newReferenceSpace = referenceSpace.getOffsetReferenceSpace(transform);
            this.renderer.xr.setReferenceSpace(newReferenceSpace);
            
            // Log movement for debugging (less frequently to reduce console spam)
            if ((this.velocity.length() > 0.1 || Math.abs(this.rotationVelocity) > 0.1) && Math.random() < 0.1) {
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
        this.handMovementActive = false;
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
            controllerInput: {
                left: this.controllerMovement.left,
                right: this.controllerMovement.right
            }
        };
    }
}