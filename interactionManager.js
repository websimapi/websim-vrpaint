import * as THREE from 'three';

export class InteractionManager {
    constructor(scene) {
        this.scene = scene;
        this.grabbedObjects = new Map(); // Track what each hand is holding
        this.multiplayerManager = null;
        this.sliderInteractions = new Map(); // Track slider interactions per hand
        this.setupSliderEventListeners();
    }

    setupSliderEventListeners() {
        // Prevent palette grabbing when slider interaction starts
        document.addEventListener('sliderInteractionStart', (event) => {
            const { handedness } = event.detail;
            this.sliderInteractions.set(handedness, true);
            console.log(`Blocking palette grab for ${handedness} due to slider interaction`);
        });

        // Allow palette grabbing when slider interaction ends
        document.addEventListener('sliderInteractionEnd', (event) => {
            const { handedness } = event.detail;
            this.sliderInteractions.delete(handedness);
            console.log(`Allowing palette grab for ${handedness} - slider interaction ended`);
        });
    }

    setMultiplayerManager(manager) {
        this.multiplayerManager = manager;
    }

    onGrab(handedness, inputType, detail, objects) {
        // If hand is already grabbing something, do not initiate another grab.
        if (this.grabbedObjects.has(handedness)) return;

        // Check if slider interaction is active for this hand
        if (this.sliderInteractions.has(handedness)) {
            console.log(`Ignoring grab for ${handedness} - slider interaction active`);
            return null;
        }

        const grabPosition = inputType === 'hand' ? detail.position : this.getControllerPosition(handedness);
        if (!grabPosition) return;
        
        let closestObject = null;
        let closestDistance = Infinity;
        
        objects.forEach(obj => {
            if (obj.userData.grabbable) {
                // For palettes, check if we're near slider area first
                if (obj.userData.type === 'palette') {
                    if (this.isNearSliderArea(grabPosition, obj)) {
                        console.log(`Near slider area, not grabbing palette for ${handedness}`);
                        return; // Skip palette grabbing if near slider
                    }
                }
                
                const distance = this.distanceToGrabbable(grabPosition, obj);
                if (distance < 0.2 && distance < closestDistance) {
                    closestObject = obj;
                    closestDistance = distance;
                }
            }
        });
        
        if (closestObject) {
            // Only allow grabbing your own objects
            if (this.multiplayerManager && closestObject.userData.clientId !== this.multiplayerManager.room?.clientId) {
                console.log("Attempted to grab another player's object.");
                return null;
            }

            this.grabbedObjects.set(handedness, closestObject);
            console.log(`${handedness} grabbed ${closestObject.userData.type}`);

            // Get controller/hand orientation at the moment of grabbing
            const handQuaternion = this.getHandQuaternion(handedness);

            if (handQuaternion) {
                // Store the offset from the controller to the object in the controller's local space
                const worldToLocal = handQuaternion.clone().invert();
                
                // Position offset
                const positionOffset = closestObject.position.clone().sub(grabPosition);
                positionOffset.applyQuaternion(worldToLocal);
                closestObject.userData.grabPositionOffset = positionOffset;

                // Rotation offset
                const rotationOffset = worldToLocal.multiply(closestObject.quaternion);
                closestObject.userData.grabRotationOffset = rotationOffset;

            } else {
                // Fallback for position-only grabbing if rotation is not available
                const offset = closestObject.position.clone().sub(grabPosition);
                closestObject.userData.grabPositionOffset = offset;
            }
        }

        return closestObject;
    }

    isNearSliderArea(position, paletteObject) {
        // Check if the grab position is near the slider area of the palette - more precise
        let sliderFound = false;
        paletteObject.traverse(child => {
            if (child.userData.isSlider) {
                const worldPos = new THREE.Vector3();
                child.getWorldPosition(worldPos);
                const distance = position.distanceTo(worldPos);
                // More precise detection that matches actual slider geometry
                if (child.userData.type === 'sliderHandle' && distance < 0.06) {
                    sliderFound = true;
                } else if (child.userData.type === 'sliderTrack' && distance < 0.04) {
                    sliderFound = true;
                } else if (child.userData.type === 'sliderCollision' && distance < 0.03) {
                    sliderFound = true;
                }
            }
        });
        return sliderFound;
    }

    onRelease(handedness) {
        const grabbedObject = this.grabbedObjects.get(handedness);
        if (grabbedObject) {
            console.log(`${handedness} released ${grabbedObject.userData.type}`);
            
            // Clear grab offsets
            if (grabbedObject.userData.grabPositionOffset) {
                delete grabbedObject.userData.grabPositionOffset;
            }
            if (grabbedObject.userData.grabRotationOffset) {
                delete grabbedObject.userData.grabRotationOffset;
            }
            
            this.grabbedObjects.delete(handedness);
            
            // Dispatch release event
            document.dispatchEvent(new CustomEvent('objectReleased', {
                detail: { 
                    handedness, 
                    objectType: grabbedObject.userData.type,
                    object: grabbedObject
                }
            }));
        }

        return grabbedObject;
    }

    updateGrabbedObjects() {
        // Update grabbed object positions and rotations
        this.grabbedObjects.forEach((object, handedness) => {
            const newPosition = this.getHandPosition(handedness);
            const newQuaternion = this.getHandQuaternion(handedness);

            if (newPosition && newQuaternion) {
                // Apply rotation offset
                if (object.userData.grabRotationOffset) {
                    object.quaternion.copy(newQuaternion).multiply(object.userData.grabRotationOffset);
                }

                // Apply position offset (rotated by the new hand orientation)
                if (object.userData.grabPositionOffset) {
                    const offset = object.userData.grabPositionOffset.clone().applyQuaternion(newQuaternion);
                    object.position.copy(newPosition).add(offset);
                } else {
                    object.position.copy(newPosition);
                }
                
                // Broadcast object move
                if (this.multiplayerManager) {
                    this.multiplayerManager.broadcastObjectUpdate(
                        object.userData.type,
                        object.position,
                        object.quaternion
                    );
                }
                
                // Dispatch object moved event
                document.dispatchEvent(new CustomEvent('objectMoved', {
                    detail: { 
                        handedness, 
                        objectType: object.userData.type,
                        position: newPosition,
                        object: object
                    }
                }));
            }
        });
    }

    getControllerPosition(handedness) {
        // Get controller position from scene manager
        const controllerData = this.getControllerData(handedness);
        return controllerData ? controllerData.controller.position.clone() : null;
    }

    getHandPosition(handedness) {
        // Try to get hand position from hand tracking first
        const handTracker = window.handTracker; // Access global hand tracker if available
        if (handTracker) {
            const pinchPos = handTracker.getLastPinchPosition(handedness);
            if (pinchPos) return pinchPos;
        }
        
        // Fallback to controller position
        return this.getControllerPosition(handedness);
    }

    getControllerQuaternion(handedness) {
        const controllerData = this.getControllerData(handedness);
        return controllerData ? controllerData.controller.quaternion.clone() : null;
    }

    getHandQuaternion(handedness) {
        // For now, hand tracking doesn't provide a reliable single orientation.
        // We'll use the controller's orientation as the primary source for rotation.
        return this.getControllerQuaternion(handedness);
    }
    
    getControllerData(handedness) {
        if (!window.sceneManager) return null;
        const controllers = window.sceneManager.getControllers();
        return controllers.find(c => c.handedness === handedness);
    }

    distanceToGrabbable(point, object) {
        if (object.userData.type === 'palette' && object.userData.size) {
            // More precise palette grabbing - use actual bounding box
            const box = new THREE.Box3().setFromObject(object);
            return box.distanceToPoint(point);
        }
        // Default to center distance for other objects
        return point.distanceTo(object.position);
    }

    getGrabbedObject(handedness) {
        return this.grabbedObjects.get(handedness);
    }

    isGrabbing(handedness) {
        return this.grabbedObjects.has(handedness);
    }
}