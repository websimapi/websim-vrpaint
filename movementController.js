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
        this.collisionRadius = 0.3; // Player collision radius
        this.raycaster = new THREE.Raycaster();
        this.scene = null; // Will be set externally
        this.collisionObjects = []; // Objects to check collision against
        this.climbableObjects = []; // Objects that can be climbed
        this.wallClimbDistance = 0.5; // Maximum distance to detect climbable walls
        
        // Wall climbing state
        this.isClimbing = false;
        this.climbingHands = new Set(); // Which hands are currently climbing
        this.climbSurfaces = new Map(); // Hand -> surface mapping
        this.climbForces = new Map(); // Forces applied while climbing
        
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
        console.log('MovementController initialized with collision detection and wall climbing');
    }
    
    // Set scene reference for collision detection
    setScene(scene) {
        this.scene = scene;
        this.updateCollisionObjects();
    }
    
    updateCollisionObjects() {
        if (!this.scene) return;
        
        this.collisionObjects = [];
        this.climbableObjects = [];
        
        this.scene.traverse((object) => {
            if (object.isMesh) {
                // Add all mesh objects as collision objects
                this.collisionObjects.push(object);
                
                // Check if object is climbable
                if (object.userData && (object.userData.climbable || object.userData.type === 'wall' || object.userData.type === 'hold')) {
                    this.climbableObjects.push(object);
                }
            }
        });
        
        console.log(`Updated collision objects: ${this.collisionObjects.length} total, ${this.climbableObjects.length} climbable`);
    }
    
    setupEventListeners() {
        // Remove old conflicting event listeners and add new simplified ones
        document.addEventListener('debugInput', (event) => {
            const detail = event.detail;
            if (detail.type === 'thumbstick') {
                this.handleThumbstickMovement(detail.handedness, detail.x, detail.y, detail.magnitude);
            }
        });
        
        // New simplified Gorilla Tag movement events
        document.addEventListener('gorillaGrabStart', (event) => {
            const detail = event.detail;
            console.log(`Gorilla grab started with ${detail.handedness} hand`);
        });
        
        document.addEventListener('gorillaGrabUpdate', (event) => {
            const detail = event.detail;
            this.applyGorillaForce(detail.handedness, detail.force);
        });
        
        document.addEventListener('gorillaGrabRelease', (event) => {
            const detail = event.detail;
            this.applyGorillaMomentum(detail.handedness, detail.momentum);
        });
        
        document.addEventListener('gorillaClimbUpdate', (event) => {
            const detail = event.detail;
            this.applyClimbForce(detail.handedness, detail.force);
        });
        
        // Keep only essential pinch events for UI interaction
        document.addEventListener('handPinch', (event) => {
            // Only for UI interaction, not movement
            console.log(`Hand pinch for UI: ${event.detail.handedness}`);
        });
    }
    
    startWallClimbing(handedness, position, surface) {
        this.climbingHands.add(handedness);
        this.climbSurfaces.set(handedness, surface);
        this.isClimbing = this.climbingHands.size > 0;
        
        console.log(`${handedness} hand started wall climbing on surface:`, surface.userData?.type || 'unknown');
    }
    
    updateWallClimbing(handedness, position, force) {
        if (!this.climbingHands.has(handedness)) return;
        
        // Apply climbing force with enhanced physics
        const climbForce = force.clone().multiplyScalar(this.climbBoost);
        
        // Add upward bias when climbing
        if (climbForce.y > 0) {
            climbForce.y *= 1.5; // Extra boost for upward climbing
        }
        
        this.climbForces.set(handedness, climbForce);
        this.activeSwingForces.set(handedness, climbForce);
    }
    
    endWallClimbing(handedness) {
        this.climbingHands.delete(handedness);
        this.climbSurfaces.delete(handedness);
        this.climbForces.delete(handedness);
        this.isClimbing = this.climbingHands.size > 0;
        
        console.log(`${handedness} hand stopped wall climbing`);
    }
    
    // Check for climbable surfaces near a hand position
    findClimbableSurface(handPosition) {
        let nearestSurface = null;
        let nearestDistance = this.wallClimbDistance;
        
        this.climbableObjects.forEach(object => {
            const distance = handPosition.distanceTo(object.position);
            
            // For box geometries (walls), check distance to faces
            if (object.geometry && object.geometry.type === 'BoxGeometry') {
                const box = new THREE.Box3().setFromObject(object);
                const closestPoint = box.clampPoint(handPosition, new THREE.Vector3());
                const actualDistance = handPosition.distanceTo(closestPoint);
                
                if (actualDistance < nearestDistance) {
                    nearestDistance = actualDistance;
                    nearestSurface = object;
                }
            } else {
                // For other objects, use simple distance check
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestSurface = object;
                }
            }
        });
        
        return nearestSurface;
    }
    
    // Collision detection
    checkCollision(currentPosition, targetPosition) {
        if (this.collisionObjects.length === 0) return targetPosition;
        
        // Create a vector from current to target position
        const direction = new THREE.Vector3().subVectors(targetPosition, currentPosition);
        const distance = direction.length();
        
        if (distance === 0) return targetPosition;
        
        direction.normalize();
        
        // Set up raycaster
        this.raycaster.set(currentPosition, direction);
        this.raycaster.far = distance + this.collisionRadius;
        
        // Check for intersections
        const intersections = this.raycaster.intersectObjects(this.collisionObjects, false);
        
        for (let intersection of intersections) {
            const hitDistance = intersection.distance;
            
            // If we hit something within our collision radius, adjust the target position
            if (hitDistance < distance + this.collisionRadius) {
                // Calculate safe position
                const safeDistance = Math.max(0, hitDistance - this.collisionRadius);
                const safePosition = new THREE.Vector3()
                    .copy(direction)
                    .multiplyScalar(safeDistance)
                    .add(currentPosition);
                
                // If we're climbing and hit a climbable surface, allow movement along the surface
                if (this.isClimbing && intersection.object.userData?.climbable) {
                    // Project movement along the surface normal
                    const normal = intersection.face.normal.clone()
                        .transformDirection(intersection.object.matrixWorld);
                    
                    const projectedMovement = direction.clone()
                        .projectOnPlane(normal)
                        .multiplyScalar(distance);
                    
                    return currentPosition.clone().add(projectedMovement);
                }
                
                return safePosition;
            }
        }
        
        return targetPosition;
    }
    
    // Enhanced collision detection for sphere-based collision
    checkSphereCollision(position, radius = this.collisionRadius) {
        const collisions = [];
        
        this.collisionObjects.forEach(object => {
            if (!object.geometry) return;
            
            // Get bounding box of object
            const box = new THREE.Box3().setFromObject(object);
            
            // Find closest point on box to sphere center
            const closestPoint = box.clampPoint(position, new THREE.Vector3());
            const distance = position.distanceTo(closestPoint);
            
            if (distance < radius) {
                // Calculate push-out vector
                const pushOut = new THREE.Vector3()
                    .subVectors(position, closestPoint)
                    .normalize()
                    .multiplyScalar(radius - distance);
                
                collisions.push({
                    object: object,
                    pushOut: pushOut,
                    distance: distance,
                    penetration: radius - distance
                });
            }
        });
        
        return collisions;
    }
    
    resolveCollisions(position) {
        const collisions = this.checkSphereCollision(position);
        let resolvedPosition = position.clone();
        
        // Apply all push-out vectors
        collisions.forEach(collision => {
            resolvedPosition.add(collision.pushOut);
            
            // If we're colliding with a climbable surface and climbing, apply special handling
            if (this.isClimbing && collision.object.userData?.climbable) {
                // Allow sliding along climbable surfaces
                console.log('Sliding along climbable surface');
            } else {
                // Regular collision - stop momentum in the collision direction
                const normalizedPushOut = collision.pushOut.clone().normalize();
                const momentumDot = this.momentum.dot(normalizedPushOut);
                
                if (momentumDot < 0) {
                    // Remove momentum component that's pushing into the collision
                    this.momentum.add(normalizedPushOut.multiplyScalar(-momentumDot));
                }
            }
        });
        
        return resolvedPosition;
    }
    
    applyGorillaForce(handedness, force) {
        // Apply the force directly to momentum
        const scaledForce = force.clone().multiplyScalar(0.016); // ~60fps scaling
        this.momentum.add(scaledForce);
        
        // Limit momentum to prevent crazy speeds
        if (this.momentum.length() > this.maxVelocity) {
            this.momentum.normalize().multiplyScalar(this.maxVelocity);
        }
        
        console.log(`Applied ${handedness} gorilla force:`, {
            force: force.toArray().map(v => v.toFixed(3)),
            newMomentum: this.momentum.toArray().map(v => v.toFixed(3)),
            magnitude: this.momentum.length().toFixed(2)
        });
    }
    
    applyClimbForce(handedness, force) {
        // Special handling for climbing forces
        const scaledForce = force.clone().multiplyScalar(0.016); // ~60fps scaling
        
        // When climbing, override gravity temporarily
        if (force.y > 0) {
            this.momentum.y = Math.max(this.momentum.y, 0); // Don't let gravity pull down while climbing up
        }
        
        this.momentum.add(scaledForce);
        
        // Higher limit for climbing
        const climbMaxVelocity = this.maxVelocity * 1.2;
        if (this.momentum.length() > climbMaxVelocity) {
            this.momentum.normalize().multiplyScalar(climbMaxVelocity);
        }
        
        console.log(`Applied ${handedness} climb force:`, {
            force: force.toArray().map(v => v.toFixed(3)),
            newMomentum: this.momentum.toArray().map(v => v.toFixed(3)),
            magnitude: this.momentum.length().toFixed(2)
        });
    }
    
    applyGorillaMomentum(handedness, momentum) {
        // Add momentum to current velocity
        this.momentum.add(momentum);
        
        // Limit maximum velocity
        if (this.momentum.length() > this.maxVelocity) {
            this.momentum.normalize().multiplyScalar(this.maxVelocity);
        }
        
        console.log(`Applied ${handedness} release momentum:`, {
            momentum: momentum.toArray().map(v => v.toFixed(3)),
            totalMomentum: this.momentum.toArray().map(v => v.toFixed(3)),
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
        // Simple ground detection - check if player is near ground level
        const session = this.renderer.xr.getSession();
        if (!session) return;
        
        const referenceSpace = this.renderer.xr.getReferenceSpace();
        if (!referenceSpace) return;
        
        // Update current height tracking
        this.currentHeight = Math.max(this.minHeight, Math.min(this.maxHeight, this.currentHeight));
        
        // Assume player height above ground
        this.isGrounded = this.currentHeight <= this.groundLevel + 0.1 && this.momentum.y <= 0;
    }
    
    updateGorillaTagPhysics(deltaTime) {
        // Apply gravity if not actively climbing
        const isActivelyClimbing = this.climbingHands.size > 0;
        
        if (!this.isGrounded) {
            if (isActivelyClimbing) {
                // Reduced gravity when climbing
                this.momentum.add(this.gravity.clone().multiplyScalar(deltaTime * 0.2));
            } else {
                // Full gravity when not climbing
                this.momentum.add(this.gravity.clone().multiplyScalar(deltaTime));
            }
        }
        
        // Apply friction
        const frictionRate = this.isGrounded ? this.groundFriction : 
                           isActivelyClimbing ? 0.99 : this.friction; // Less friction when climbing
        this.momentum.multiplyScalar(frictionRate);
        
        // Ground collision with proper bounce
        if (this.currentHeight <= this.groundLevel && this.momentum.y < 0) {
            this.momentum.y = Math.abs(this.momentum.y) * 0.1; // Small bounce
            this.currentHeight = this.groundLevel;
            this.isGrounded = true;
        } else if (this.currentHeight > this.groundLevel + 0.1) {
            this.isGrounded = false;
        }
        
        // Ceiling collision
        if (this.currentHeight >= this.maxHeight && this.momentum.y > 0) {
            this.momentum.y = -Math.abs(this.momentum.y) * 0.2; // Bounce down
            this.currentHeight = this.maxHeight;
        }
        
        // Prevent falling through floor
        if (this.currentHeight < this.minHeight) {
            this.currentHeight = this.minHeight;
            this.momentum.y = Math.max(0, this.momentum.y);
        }
        
        console.log('Physics update:', {
            height: this.currentHeight.toFixed(2),
            momentum: this.momentum.toArray().map(v => v.toFixed(2)),
            isGrounded: this.isGrounded,
            isClimbing: isActivelyClimbing
        });
    }
    
    applyActiveForces(deltaTime) {
        // Apply forces from currently active swings/climbs
        this.activeSwingForces.forEach((force, handedness) => {
            const scaledForce = force.clone().multiplyScalar(deltaTime);
            this.momentum.add(scaledForce);
            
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
            // Use only momentum-based movement for Gorilla Tag style
            const movement = this.momentum.clone().multiplyScalar(deltaTime);
            
            // Calculate target position
            const targetPos = this.playerPosition.clone().add(movement);
            
            // Apply collision detection
            const finalPos = this.resolveCollisions(targetPos);
            
            // Calculate actual movement after collision resolution
            const actualMovement = new THREE.Vector3().subVectors(finalPos, this.playerPosition);
            
            // Update current height and position
            this.currentHeight += actualMovement.y;
            this.currentHeight = Math.max(this.minHeight, Math.min(this.maxHeight, this.currentHeight));
            this.playerPosition.copy(finalPos);
            
            // Apply the transform
            const transform = new XRRigidTransform(
                {
                    x: actualMovement.x,
                    y: actualMovement.y,
                    z: actualMovement.z,
                    w: 1
                },
                {
                    x: 0,
                    y: 0,
                    z: 0,
                    w: 1
                }
            );
            
            const newReferenceSpace = referenceSpace.getOffsetReferenceSpace(transform);
            this.renderer.xr.setReferenceSpace(newReferenceSpace);
            
            // Log significant movement
            if (actualMovement.length() > 0.01) {
                console.log('Movement applied:', {
                    movement: actualMovement.toArray().map(v => v.toFixed(3)),
                    momentum: this.momentum.toArray().map(v => v.toFixed(2)),
                    height: this.currentHeight.toFixed(2),
                    isGrounded: this.isGrounded,
                    momentumMagnitude: this.momentum.length().toFixed(2)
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
            isClimbing: this.isClimbing,
            climbingHands: Array.from(this.climbingHands),
            activeSwingForces: this.activeSwingForces.size,
            totalVelocity: this.momentum.clone().add(this.velocity).length(),
            currentHeight: this.currentHeight,
            maxHeight: this.maxHeight,
            minHeight: this.minHeight,
            playerPosition: this.playerPosition.toArray(),
            collisionObjects: this.collisionObjects.length,
            climbableObjects: this.climbableObjects.length
        };
    }
}