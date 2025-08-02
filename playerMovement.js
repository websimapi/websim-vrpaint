import * as THREE from 'three';

export class PlayerMovement {
    constructor(camera, renderer) {
        this.camera = camera;
        this.renderer = renderer;
        this.moveSpeed = 3.0; // Units per second
        this.rotationSpeed = 1.5; // Radians per second
        this.deadzone = 0.1;
        
        // Movement state
        this.velocity = new THREE.Vector3();
        this.isVRActive = false;
        
        // Store base reference space for movement
        this.baseReferenceSpace = null;
        
        this.setupEventListeners();
        
        console.log('PlayerMovement initialized with camera:', camera);
    }
    
    setupEventListeners() {
        // Listen for VR session events
        this.renderer.xr.addEventListener('sessionstart', () => {
            this.isVRActive = true;
            this.baseReferenceSpace = this.renderer.xr.getReferenceSpace();
            console.log('PlayerMovement: VR session started, movement enabled');
        });
        
        this.renderer.xr.addEventListener('sessionend', () => {
            this.isVRActive = false;
            this.velocity.set(0, 0, 0);
            console.log('PlayerMovement: VR session ended, movement disabled');
        });
    }
    
    update(deltaTime, controllerManager) {
        if (!this.isVRActive || !controllerManager) return;
        
        // Get left controller movement input
        const leftControllerState = controllerManager.getGamepadState('left');
        if (!leftControllerState || !leftControllerState.axes || leftControllerState.axes.length < 2) {
            return;
        }
        
        const leftStickX = leftControllerState.axes[0] || 0; // Strafe
        const leftStickY = leftControllerState.axes[1] || 0; // Forward/Back
        
        // Apply deadzone
        const stickMagnitude = Math.sqrt(leftStickX * leftStickX + leftStickY * leftStickY);
        if (stickMagnitude < this.deadzone) {
            this.velocity.set(0, 0, 0);
            return;
        }
        
        // Calculate movement direction based on camera orientation
        const cameraDirection = new THREE.Vector3();
        this.camera.getWorldDirection(cameraDirection);
        
        // Create right vector (perpendicular to forward)
        const rightVector = new THREE.Vector3();
        rightVector.crossVectors(cameraDirection, this.camera.up).normalize();
        
        // Create forward vector (parallel to ground)
        const forwardVector = new THREE.Vector3();
        forwardVector.crossVectors(this.camera.up, rightVector).normalize();
        
        // Calculate movement vector
        const moveVector = new THREE.Vector3();
        moveVector.addScaledVector(rightVector, leftStickX); // Strafe
        moveVector.addScaledVector(forwardVector, -leftStickY); // Forward (inverted Y)
        
        // Apply speed and time
        this.velocity.copy(moveVector).multiplyScalar(this.moveSpeed * stickMagnitude);
        
        // Apply movement to camera position
        const movement = this.velocity.clone().multiplyScalar(deltaTime);
        this.camera.position.add(movement);
        
        // Log movement for debugging
        if (stickMagnitude > this.deadzone) {
            console.log('PlayerMovement: Moving', {
                leftStickX: leftStickX.toFixed(3),
                leftStickY: leftStickY.toFixed(3),
                magnitude: stickMagnitude.toFixed(3),
                velocity: {
                    x: this.velocity.x.toFixed(3),
                    y: this.velocity.y.toFixed(3),
                    z: this.velocity.z.toFixed(3)
                },
                cameraPosition: {
                    x: this.camera.position.x.toFixed(3),
                    y: this.camera.position.y.toFixed(3),
                    z: this.camera.position.z.toFixed(3)
                }
            });
        }
    }
    
    // Handle right stick for camera rotation (optional)
    updateCameraRotation(deltaTime, controllerManager) {
        if (!this.isVRActive || !controllerManager) return;
        
        const rightControllerState = controllerManager.getGamepadState('right');
        if (!rightControllerState || !rightControllerState.axes || rightControllerState.axes.length < 4) {
            return;
        }
        
        const rightStickX = rightControllerState.axes[2] || 0; // Camera left/right
        const rightStickY = rightControllerState.axes[3] || 0; // Camera up/down
        
        // Apply deadzone
        const stickMagnitude = Math.sqrt(rightStickX * rightStickX + rightStickY * rightStickY);
        if (stickMagnitude < this.deadzone) return;
        
        // Apply rotation (this is optional for VR as head tracking usually handles this)
        const rotationAmount = this.rotationSpeed * stickMagnitude * deltaTime;
        
        if (Math.abs(rightStickX) > this.deadzone) {
            this.camera.rotateY(-rightStickX * rotationAmount);
        }
        
        console.log('PlayerMovement: Camera rotation', {
            rightStickX: rightStickX.toFixed(3),
            rightStickY: rightStickY.toFixed(3),
            rotationAmount: rotationAmount.toFixed(3)
        });
    }
    
    setMoveSpeed(speed) {
        this.moveSpeed = speed;
        console.log(`PlayerMovement: Move speed set to ${speed}`);
    }
    
    setDeadzone(deadzone) {
        this.deadzone = deadzone;
        console.log(`PlayerMovement: Deadzone set to ${deadzone}`);
    }
}