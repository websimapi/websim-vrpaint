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
        
        // Create player rig for VR movement
        this.playerRig = new THREE.Group();
        this.playerRig.add(this.camera);
        
        // Store original camera parent for cleanup
        this.originalCameraParent = null;
        
        this.setupEventListeners();
        
        console.log('PlayerMovement initialized with simplified VR movement system');
    }
    
    setupEventListeners() {
        // Listen for VR session events
        this.renderer.xr.addEventListener('sessionstart', () => {
            this.isVRActive = true;
            
            // Set up player rig for VR
            this.originalCameraParent = this.camera.parent;
            if (this.originalCameraParent) {
                this.originalCameraParent.remove(this.camera);
                this.originalCameraParent.add(this.playerRig);
            }
            this.playerRig.add(this.camera);
            
            // Reset position
            this.playerRig.position.set(0, 0, 0);
            this.velocity.set(0, 0, 0);
            
            console.log('PlayerMovement: VR session started, player rig created');
        });
        
        this.renderer.xr.addEventListener('sessionend', () => {
            this.isVRActive = false;
            this.velocity.set(0, 0, 0);
            
            // Restore original camera setup
            if (this.originalCameraParent) {
                this.playerRig.remove(this.camera);
                this.originalCameraParent.remove(this.playerRig);
                this.originalCameraParent.add(this.camera);
            }
            
            console.log('PlayerMovement: VR session ended, camera restored');
        });
    }
    
    update(deltaTime, controllerManager) {
        if (!this.isVRActive || !controllerManager || !this.playerRig.parent) {
            return;
        }
        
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
        
        // Get the VR camera for direction calculation
        const vrCamera = this.renderer.xr.getCamera();
        
        // Calculate movement direction based on camera orientation
        const cameraDirection = new THREE.Vector3();
        vrCamera.getWorldDirection(cameraDirection);
        
        // Create right vector (perpendicular to forward)
        const rightVector = new THREE.Vector3();
        rightVector.crossVectors(cameraDirection, new THREE.Vector3(0, 1, 0)).normalize();
        
        // Create forward vector (parallel to ground - project camera direction onto XZ plane)
        const forwardVector = new THREE.Vector3(cameraDirection.x, 0, cameraDirection.z).normalize();
        
        // Calculate movement vector
        const moveVector = new THREE.Vector3();
        moveVector.addScaledVector(rightVector, leftStickX); // Strafe
        moveVector.addScaledVector(forwardVector, -leftStickY); // Forward (inverted Y)
        
        // Apply speed and time
        this.velocity.copy(moveVector).multiplyScalar(this.moveSpeed * stickMagnitude);
        
        // Apply movement directly to player rig
        const movement = this.velocity.clone().multiplyScalar(deltaTime);
        this.playerRig.position.add(movement);
        
        // Log movement for debugging
        console.log('PlayerMovement: Moving player rig', {
            leftStickX: leftStickX.toFixed(3),
            leftStickY: leftStickY.toFixed(3),
            magnitude: stickMagnitude.toFixed(3),
            velocity: {
                x: this.velocity.x.toFixed(3),
                y: this.velocity.y.toFixed(3),
                z: this.velocity.z.toFixed(3)
            },
            playerRigPosition: {
                x: this.playerRig.position.x.toFixed(3),
                y: this.playerRig.position.y.toFixed(3),
                z: this.playerRig.position.z.toFixed(3)
            },
            deltaTime: deltaTime.toFixed(4)
        });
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
        
        // Apply rotation to player rig (this rotates the entire play area)
        const rotationAmount = this.rotationSpeed * stickMagnitude * deltaTime;
        
        if (Math.abs(rightStickX) > this.deadzone) {
            this.playerRig.rotateY(-rightStickX * rotationAmount);
        }
        
        console.log('PlayerMovement: Player rig rotation', {
            rightStickX: rightStickX.toFixed(3),
            rightStickY: rightStickY.toFixed(3),
            rotationAmount: rotationAmount.toFixed(3),
            playerRigRotation: this.playerRig.rotation.y.toFixed(3)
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
    
    getPlayerRig() {
        return this.playerRig;
    }
}