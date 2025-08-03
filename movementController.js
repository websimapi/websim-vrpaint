import * as THREE from 'three';

export class MovementController {
    constructor(renderer) {
        this.renderer = renderer;
        this.moveSpeed = 3.0; // units per second
        this.rotateSpeed = 1.5; // radians per second
        this.smoothFactor = 0.1;
        
        // Traditional movement state (now secondary)
        this.velocity = new THREE.Vector3();
        this.targetVelocity = new THREE.Vector3();
        this.rotationVelocity = 0;
        this.targetRotationVelocity = 0;
        
        // Gorilla Tag physics-based movement
        this.momentum = new THREE.Vector3();
        this.gravity = new THREE.Vector3(0, -9.8, 0);
        this.friction = 0.95; // Air resistance
        this.groundFriction = 0.85; // Ground friction
        this.maxVelocity = 15; // Maximum movement speed
        this.isGrounded = false;
        this.groundLevel = 0;
        this.maxHeight = 10; // Maximum allowed height
        this.minHeight = -1; // Minimum allowed height (slightly below ground)
        
        // Collision detection
        this.raycaster = new THREE.Raycaster();
        this.collisionObjects = [];
        this.playerRadius = 0.3; // Player collision radius
        this.playerHeight = 1.8; // Player height
        this.climbReach = 0.6; // How far hands can reach for climbing
        
        // Swing/climb forces
        this.activeSwingForces = new Map(); // Forces from each hand
        this.swingDampening = 0.98; // How quickly swing forces decay
        this.climbBoost = 1.5; // Multiplier for climbing forces
        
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
        
        // Controller movement state (secondary control method)
        this.controllerMovement = {
            left: { x: 0, y: 0 },
            right: { x: 0, y: 0 }
        };
        
        // Current player position tracking
        this.currentHeight = 0;
        this.playerPosition = new THREE.Vector3(0, 0, 0);
        
        this.setupEventListeners();
        console.log('MovementController initialized with Gorilla Tag physics and collision detection');
    }
    
    // Add collision objects to check against
    setCollisionObjects(objects) {
        this.collisionObjects = objects;
        console.log(`Collision detection enabled for ${objects.length} objects`);
    }
    
    // Check if movement would cause collision
    checkCollision(proposedPosition, direction) {
        if (this.collisionObjects.length === 0) return false;
        
        // Cast rays in multiple directions around the player
        const directions = [
            direction.clone().normalize(), // Forward
            new THREE.Vector3(0, -1, 0), // Down
            new THREE.Vector3(0, 1, 0)   // Up
        ];
        
        for (let dir of directions) {
            this.raycaster.set(this.playerPosition, dir);
            const intersects = this.raycaster.intersectObjects(this.collisionObjects, true);
            
            if (intersects.length > 0) {
                const distance = intersects[0].distance;
                const minDistance = dir.y === 0 ? this.playerRadius : 
                                 dir.y > 0 ? this.playerHeight : 0.1;
                
                if (distance < minDistance) {
                    return { collision: true, object: intersects[0].object, distance, normal: intersects[0].face?.normal };
                }
            }
        }
        
        return { collision: false };
    }
    
    // Check if there's a valid surface to climb at given position
    checkClimbableSurface(handPosition) {
        if (this.collisionObjects.length === 0) return false;
        
        // Cast rays from hand position in multiple directions to find surfaces
        const directions = [
            new THREE.Vector3(0, 0, 1),   // Forward
            new THREE.Vector3(0, 0, -1),  // Backward
            new THREE.Vector3(1, 0, 0),   // Right
            new THREE.Vector3(-1, 0, 0),  // Left
            new THREE.Vector3(0, -1, 0)   // Down (for ledges)
        ];
        
        for (let direction of directions) {
            this.raycaster.set(handPosition, direction);
            const intersects = this.raycaster.intersectObjects(this.collisionObjects, true);
            
            if (intersects.length > 0 && intersects[0].distance < this.climbReach) {
                const object = intersects[0].object;
                // Check if object is marked as climbable or is a valid climbing surface
                if (object.userData.climbable || object.userData.type === 'wall' || 
                    object.userData.type === 'hold' || object.userData.type === 'platform') {
                    return {
                        valid: true,
                        object: object,
                        point: intersects[0].point,
                        normal: intersects[0].face?.normal || new THREE.Vector3(0, 1, 0),
                        distance: intersects[0].distance
                    };
                }
            }
        }
        
        return { valid: false };
    }
    
    setupEventListeners() {
        // Traditional thumbstick input (now secondary)
        document.addEventListener('debugInput', (event) => {
            const detail = event.detail;
            if (detail.type === 'thumbstick') {
                this.handleThumbstickMovement(detail.handedness, detail.x, detail.y, detail.magnitude);
            }
        });
        
        // Gorilla Tag hand-based movement events
        document.addEventListener('swingStart', (event) => {
            const detail = event.detail;
            console.log(`Swing started with ${detail.handedness} hand`);
        });
        
        document.addEventListener('swingUpdate', (event) => {
            const detail = event.detail;
            // Validate swing is still possible (hand near object)
            if (detail.object && detail.position) {
                const distance = detail.position.distanceTo(detail.object.position);
                if (distance < this.climbReach * 2) {
                    this.activeSwingForces.set(detail.handedness, detail.force);
                } else {
                    // Too far from object, end swing
                    this.activeSwingForces.delete(detail.handedness);
                }
            }
        });
        
        document.addEventListener('swingRelease', (event) => {
            const detail = event.detail;
            this.applySwingMomentum(detail.handedness, detail.momentum);
            this.activeSwingForces.delete(detail.handedness);
        });
        
        document.addEventListener('climbStart', (event) => {
            const detail = event.detail;
            // Validate climbing surface exists
            const surface = this.checkClimbableSurface(detail.position);
            if (surface.valid) {
                console.log(`Climb started with ${detail.handedness} hand on valid surface`);
            } else {
                console.log(`Climb attempt failed - no valid surface near ${detail.handedness} hand`);
            }
        });
        
        document.addEventListener('climbUpdate', (event) => {
            const detail = event.detail;
            // Only apply climb forces if we're still near a valid surface
            const surface = this.checkClimbableSurface(detail.position);
            if (surface.valid) {
                const force = detail.force.clone();
                if (detail.isClimbing) {
                    force.multiplyScalar(this.climbBoost);
                }
                this.activeSwingForces.set(detail.handedness, force);
            } else {
                // No valid surface, remove climb force
                this.activeSwingForces.delete(detail.handedness);
            }
        });
        
        document.addEventListener('climbRelease', (event) => {
            const detail = event.detail;
            let momentum = detail.momentum.clone();
            if (detail.isClimbing) {
                momentum.multiplyScalar(this.climbBoost);
            }
            this.applySwingMomentum(detail.handedness, momentum);
            this.activeSwingForces.delete(detail.handedness);
        });
        
        document.addEventListener('airGrab', (event) => {
            const detail = event.detail;
            console.log(`Air grab with ${detail.handedness} hand for push-off`);
        });
        
        // Traditional hand pinch events (now secondary)
        document.addEventListener('handPinch', (event) => {
            const detail = event.detail;
            this.startHandMovement(detail.handedness, detail.position);
        });
        
        document.addEventListener('handPinchEnd', (event) => {
            const detail = event.detail;
            this.endHandMovement(detail.handedness);
        });
    }
    
    applySwingMomentum(handedness, momentum) {
        // Add momentum to current velocity with some scaling
        const scaledMomentum = momentum.clone().multiplyScalar(0.6); // Reduced from 0.8
        this.momentum.add(scaledMomentum);
        
        // Limit maximum velocity
        if (this.momentum.length() > this.maxVelocity) {
            this.momentum.normalize().multiplyScalar(this.maxVelocity);
        }
        
        console.log(`Applied ${handedness} hand momentum:`, {
            momentum: momentum.toArray(),
            totalMomentum: this.momentum.toArray(),
            magnitude: this.momentum.length().toFixed(2)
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
            // Up/down movement based on Y axis - with limits
            const verticalInput = y * this.moveSpeed;
            if (this.currentHeight < this.maxHeight && verticalInput > 0) {
                this.targetVelocity.y = verticalInput;
            } else if (this.currentHeight > this.minHeight && verticalInput < 0) {
                this.targetVelocity.y = verticalInput;
            } else {
                this.targetVelocity.y = 0;
            }
        }
        
        console.log(`Movement input - ${handedness}: forward/back: ${y.toFixed(2)}, strafe: ${x.toFixed(2)}`);
    }
    
    startHandMovement(handedness, position) {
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
        if (!this.handMovementActive[handedness] || !handPosition) return;
        
        // Calculate movement delta from reference position
        const delta = new THREE.Vector3().subVectors(handPosition, this.handMovementReference[handedness]);
        
        // Apply movement based on hand displacement with higher sensitivity and fixed inversion
        const sensitivity = 5.0; // Increased from 2.0
        const handVelocity = new THREE.Vector3(
            delta.x * sensitivity * this.moveSpeed,
            0, // Disable Y movement from hand tracking to prevent infinite climbing
            delta.z * sensitivity * this.moveSpeed // Removed negative sign to fix inversion
        );
        
        // Only allow Y movement if within limits and delta is significant
        if (Math.abs(delta.y) > 0.01) {
            const yVelocity = delta.y * sensitivity * this.moveSpeed;
            if (this.currentHeight < this.maxHeight && yVelocity > 0) {
                handVelocity.y = yVelocity * 0.5; // Reduced Y sensitivity
            } else if (this.currentHeight > this.minHeight && yVelocity < 0) {
                handVelocity.y = yVelocity * 0.5; // Reduced Y sensitivity
            }
        }
        
        // Add this hand's contribution to target velocity
        this.targetVelocity.add(handVelocity);
        
        // Update reference position for smooth continuous movement
        this.handMovementReference[handedness].lerp(handPosition, 0.1);
    }
    
    update(deltaTime, handTracker) {
        // Update ground detection
        this.updateGroundDetection();
        
        // Apply Gorilla Tag physics
        this.updateGorillaTagPhysics(deltaTime);
        
        // Apply active swing/climb forces
        this.applyActiveForces(deltaTime);
        
        // Traditional hand movement (secondary)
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
        
        // Traditional controller movement (secondary)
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
            // Only reset Y velocity if not being controlled and within bounds
            if (this.currentHeight <= this.groundLevel + 0.1 || this.currentHeight >= this.maxHeight - 0.1) {
                this.targetVelocity.y = 0;
            }
        }
        
        // Smooth velocity transitions
        this.velocity.lerp(this.targetVelocity, this.smoothFactor);
        this.rotationVelocity = THREE.MathUtils.lerp(
            this.rotationVelocity, 
            this.targetRotationVelocity, 
            this.smoothFactor
        );
        
        // Apply all movement
        if (this.momentum.length() > 0.01 || this.velocity.length() > 0.01 || Math.abs(this.rotationVelocity) > 0.01) {
            this.applyMovement(deltaTime);
        }
    }
    
    updateGroundDetection() {
        // Enhanced ground detection using raycasting
        const session = this.renderer.xr.getSession();
        if (!session) return;
        
        // Cast ray downward from player position
        const downDirection = new THREE.Vector3(0, -1, 0);
        this.raycaster.set(this.playerPosition, downDirection);
        
        if (this.collisionObjects.length > 0) {
            const intersects = this.raycaster.intersectObjects(this.collisionObjects, true);
            
            if (intersects.length > 0) {
                const groundDistance = intersects[0].distance;
                const groundPoint = intersects[0].point;
                
                // Update ground level based on actual geometry
                this.groundLevel = groundPoint.y;
                this.isGrounded = groundDistance < 0.15 && this.momentum.y <= 0;
                
                // Prevent falling through ground
                if (this.playerPosition.y < this.groundLevel + 0.1) {
                    this.playerPosition.y = this.groundLevel + 0.1;
                    this.currentHeight = this.groundLevel + 0.1;
                    if (this.momentum.y < 0) {
                        this.momentum.y = 0;
                    }
                    this.isGrounded = true;
                }
            } else {
                // No ground detected, use default
                this.isGrounded = this.currentHeight <= this.groundLevel + 0.1 && this.momentum.y <= 0;
            }
        } else {
            // Fallback to simple ground detection
            this.isGrounded = this.currentHeight <= this.groundLevel + 0.1 && this.momentum.y <= 0;
        }
        
        // Update current height tracking
        this.currentHeight = Math.max(this.minHeight, Math.min(this.maxHeight, this.currentHeight));
    }
    
    updateGorillaTagPhysics(deltaTime) {
        // Apply gravity if not grounded
        if (!this.isGrounded && this.currentHeight > this.minHeight) {
            this.momentum.add(this.gravity.clone().multiplyScalar(deltaTime));
        }
        
        // Apply friction
        const frictionRate = this.isGrounded ? this.groundFriction : this.friction;
        this.momentum.multiplyScalar(frictionRate);
        
        // Prevent infinite falling
        if (this.momentum.y < -20) {
            this.momentum.y = -20;
        }
        
        // Prevent infinite climbing - clamp Y momentum more aggressively
        if (this.momentum.y > 8) {
            this.momentum.y = 8;
        }
        
        // Ground collision with improved detection
        if (this.currentHeight <= this.groundLevel + 0.1 && this.momentum.y < 0) {
            this.momentum.y = Math.max(0, this.momentum.y * 0.1); // Absorb downward momentum
            this.currentHeight = this.groundLevel + 0.1;
            this.isGrounded = true;
        }
        
        // Ceiling collision
        if (this.currentHeight >= this.maxHeight && this.momentum.y > 0) {
            this.momentum.y = 0;
            this.currentHeight = this.maxHeight;
        }
    }
    
    applyActiveForces(deltaTime) {
        // Apply forces from currently active swings/climbs with collision checking
        this.activeSwingForces.forEach((force, handedness) => {
            const scaledForce = force.clone().multiplyScalar(deltaTime);
            
            // Check if the force would cause collision
            const proposedMovement = scaledForce.clone();
            const collision = this.checkCollision(
                this.playerPosition.clone().add(proposedMovement), 
                proposedMovement.normalize()
            );
            
            if (!collision.collision) {
                this.momentum.add(scaledForce);
            } else {
                // Collision detected, modify force based on surface normal
                if (collision.normal) {
                    // Slide along the surface instead of stopping
                    const slideForce = scaledForce.clone();
                    slideForce.projectOnPlane(collision.normal);
                    this.momentum.add(slideForce.multiplyScalar(0.5));
                }
                console.log(`Collision prevented for ${handedness} hand force`);
            }
            
            // Dampen the force over time
            force.multiplyScalar(this.swingDampening);
        });
        
        // Remove very weak forces
        this.activeSwingForces.forEach((force, handedness) => {
            if (force.length() < 0.01) {
                this.activeSwingForces.delete(handedness);
            }
        });
    }
    
    applyMovement(deltaTime) {
        const session = this.renderer.xr.getSession();
        if (!session) return;
        
        const referenceSpace = this.renderer.xr.getReferenceSpace();
        if (!referenceSpace) return;
        
        try {
            // Combine momentum-based movement with traditional movement
            const totalVelocity = new THREE.Vector3()
                .addVectors(this.momentum, this.velocity)
                .multiplyScalar(deltaTime);
            
            // Clamp Y velocity to prevent infinite climbing
            totalVelocity.y = Math.max(-8 * deltaTime, Math.min(6 * deltaTime, totalVelocity.y));
            
            // Check collision before applying movement
            const newPosition = this.playerPosition.clone().add(totalVelocity);
            const collision = this.checkCollision(newPosition, totalVelocity.normalize());
            
            let finalVelocity = totalVelocity.clone();
            
            if (collision.collision) {
                if (collision.normal) {
                    // Slide along collision surface
                    finalVelocity.projectOnPlane(collision.normal);
                    finalVelocity.multiplyScalar(0.7); // Reduce speed when sliding
                    console.log('Collision detected, sliding along surface');
                } else {
                    // Stop movement if no normal available
                    finalVelocity.multiplyScalar(0.1);
                }
            }
            
            // Update player position
            this.playerPosition.add(finalVelocity);
            
            // Update current height
            this.currentHeight = this.playerPosition.y;
            this.currentHeight = Math.max(this.minHeight, Math.min(this.maxHeight, this.currentHeight));
            
            // If at limits, zero out Y velocity
            if (this.currentHeight <= this.minHeight || this.currentHeight >= this.maxHeight) {
                finalVelocity.y = 0;
                this.momentum.y = Math.max(-1, Math.min(1, this.momentum.y * 0.5));
                this.velocity.y = 0;
                this.targetVelocity.y = 0;
            }
            
            // Get current transform
            const transform = new XRRigidTransform(
                {
                    x: finalVelocity.x,
                    y: finalVelocity.y,
                    z: finalVelocity.z,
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
            if (finalVelocity.length() > 0.01 || Math.abs(this.rotationVelocity) > 0.1) {
                console.log('Enhanced Gorilla Tag movement applied:', {
                    momentum: {
                        x: this.momentum.x.toFixed(2),
                        y: this.momentum.y.toFixed(2),
                        z: this.momentum.z.toFixed(2),
                        magnitude: this.momentum.length().toFixed(2)
                    },
                    velocity: {
                        x: this.velocity.x.toFixed(2),
                        y: this.velocity.y.toFixed(2),
                        z: this.velocity.z.toFixed(2)
                    },
                    totalMovement: finalVelocity.length().toFixed(2),
                    currentHeight: this.currentHeight.toFixed(2),
                    isGrounded: this.isGrounded,
                    activeForces: this.activeSwingForces.size,
                    collisionActive: collision.collision
                });
            }
            
        } catch (error) {
            console.error('Error applying Enhanced Gorilla Tag movement:', error);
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
        
        // Reset Gorilla Tag physics
        this.momentum.set(0, 0, 0);
        this.activeSwingForces.clear();
        this.isGrounded = false;
        this.currentHeight = 0;
        this.playerPosition.set(0, 0, 0);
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
            },
            momentum: this.momentum.toArray(),
            isGrounded: this.isGrounded,
            activeSwingForces: this.activeSwingForces.size,
            totalVelocity: this.momentum.clone().add(this.velocity).length(),
            currentHeight: this.currentHeight,
            maxHeight: this.maxHeight,
            minHeight: this.minHeight
        };
    }
}