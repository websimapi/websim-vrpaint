import * as THREE from 'three';

export class InteractionManager {
    constructor(scene) {
        this.scene = scene;
        this.grabbedObjects = new Map(); // Track what each hand is holding
        this.multiplayerManager = null;
    }

    setMultiplayerManager(manager) {
        this.multiplayerManager = manager;
    }

    onGrab(handedness, inputType, detail, objects) {
        // If hand is already grabbing something, do not initiate another grab.
        if (this.grabbedObjects.has(handedness)) return;

        const grabPosition = inputType === 'hand' ? detail.position : this.getControllerPosition(handedness);
        if (!grabPosition) return;
        
        let closestObject = null;
        let closestDistance = Infinity;
        
        objects.forEach(obj => {
            if (obj.userData.grabbable) {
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
            
            // Store the offset from the object's center to the grab point
            const offset = closestObject.position.clone().sub(grabPosition);
            closestObject.userData.grabOffset = offset;
        }

        return closestObject;
    }

    onRelease(handedness) {
        const grabbedObject = this.grabbedObjects.get(handedness);
        if (grabbedObject) {
            console.log(`${handedness} released ${grabbedObject.userData.type}`);
            
            // Clear grab offset
            if (grabbedObject.userData.grabOffset) {
                delete grabbedObject.userData.grabOffset;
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
        // Update grabbed object positions
        this.grabbedObjects.forEach((object, handedness) => {
            const newPosition = this.getHandPosition(handedness);
            if (newPosition) {
                // Apply grab offset
                if (object.userData.grabOffset) {
                    object.position.copy(newPosition.clone().add(object.userData.grabOffset));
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
        const controllers = this.scene.children.filter(child => 
            child.userData && child.userData.isController && child.userData.handedness === handedness
        );
        
        if (controllers.length > 0) {
            return controllers[0].position.clone();
        }
        
        return null;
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

    distanceToGrabbable(point, object) {
        if (object.userData.type === 'palette' && object.userData.size) {
            const halfSize = object.userData.size.clone().multiplyScalar(0.5);
            const box = new THREE.Box3().setFromCenterAndSize(object.position, object.userData.size);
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