import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        this.selectedObjects = new Map();
        this.handGrabbedObjects = new Map();
        this.raycaster = new THREE.Raycaster();
        this.grabDistance = 0.5; // Maximum distance for hand grabs
        
        this.createInteractiveObjects();
        this.setupEventListeners();
    }

    createInteractiveObjects() {
        // Create interactive cubes
        const colors = [0xff6b6b, 0x4ecdc4, 0x45b7d1, 0xf9ca24, 0xf0932b, 0xeb4d4b];
        
        for (let i = 0; i < 6; i++) {
            const geometry = new THREE.BoxGeometry(0.3, 0.3, 0.3);
            const material = new THREE.MeshStandardMaterial({ 
                color: colors[i],
                roughness: 0.3,
                metalness: 0.1
            });
            const cube = new THREE.Mesh(geometry, material);
            
            // Position cubes in a circle
            const angle = (i / 6) * Math.PI * 2;
            cube.position.x = Math.cos(angle) * 2;
            cube.position.y = 1.5;
            cube.position.z = Math.sin(angle) * 2;
            
            cube.castShadow = true;
            cube.receiveShadow = true;
            cube.userData = { 
                originalColor: colors[i],
                originalPosition: cube.position.clone(),
                isInteractive: true,
                swingable: true, // Can be used for swinging
                id: i
            };
            
            this.scene.add(cube);
            this.objects.push(cube);
        }

        // Create floating spheres (now swingable)
        for (let i = 0; i < 4; i++) {
            const geometry = new THREE.SphereGeometry(0.15, 16, 16);
            const material = new THREE.MeshStandardMaterial({ 
                color: 0xffffff,
                transparent: true,
                opacity: 0.8,
                emissive: 0x222222
            });
            const sphere = new THREE.Mesh(geometry, material);
            
            sphere.position.x = (Math.random() - 0.5) * 4;
            sphere.position.y = 3 + Math.random() * 2; // Higher for swinging
            sphere.position.z = (Math.random() - 0.5) * 4;
            
            sphere.userData = {
                originalPosition: sphere.position.clone(),
                isInteractive: true,
                swingable: true, // Can be grabbed for swinging
                floating: true,
                floatSpeed: 0.5 + Math.random() * 0.5,
                id: `sphere_${i}`
            };
            
            this.scene.add(sphere);
            this.objects.push(sphere);
        }
        
        // Add rope/vine objects for enhanced swinging
        this.createSwingRopes();
    }
    
    createSwingRopes() {
        // Create rope/vine objects specifically for swinging
        for (let i = 0; i < 3; i++) {
            const ropeGeometry = new THREE.CylinderGeometry(0.02, 0.02, 3);
            const ropeMaterial = new THREE.MeshStandardMaterial({ 
                color: 0x8B4513, // Brown color for rope
                roughness: 0.9,
                metalness: 0.1
            });
            const rope = new THREE.Mesh(ropeGeometry, ropeMaterial);
            
            rope.position.x = (Math.random() - 0.5) * 6;
            rope.position.y = 4;
            rope.position.z = (Math.random() - 0.5) * 6;
            
            rope.castShadow = true;
            rope.userData = {
                isInteractive: true,
                swingable: true,
                type: 'rope',
                id: `rope_${i}`
            };
            
            // Add attachment point at top
            const attachmentGeometry = new THREE.SphereGeometry(0.05);
            const attachmentMaterial = new THREE.MeshStandardMaterial({ 
                color: 0x444444,
                metalness: 0.8
            });
            const attachment = new THREE.Mesh(attachmentGeometry, attachmentMaterial);
            attachment.position.copy(rope.position);
            attachment.position.y += 1.5;
            
            this.scene.add(rope);
            this.scene.add(attachment);
            this.objects.push(rope);
        }
    }

    setupEventListeners() {
        document.addEventListener('vrColorChange', (event) => {
            this.changeRandomObjectColor();
        });

        // Listen for hand pinch events
        document.addEventListener('handPinch', (event) => {
            this.onHandPinchStart(event.detail.handedness, event.detail.position);
        });

        document.addEventListener('handPinchEnd', (event) => {
            this.onHandPinchEnd(event.detail.handedness);
        });
    }

    update(time) {
        // Animate floating objects
        this.objects.forEach(obj => {
            if (obj.userData.floating && !this.isObjectGrabbed(obj)) {
                obj.position.y = obj.userData.originalPosition.y + 
                    Math.sin(time * 0.001 * obj.userData.floatSpeed) * 0.5;
                obj.rotation.y += 0.01;
            }
        });

        // Update controller-selected objects with improved positioning
        this.selectedObjects.forEach((data, controllerId) => {
            if (data.object && data.controller) {
                // Smooth interpolation for better grab feel
                const targetPosition = new THREE.Vector3();
                const targetQuaternion = new THREE.Quaternion();
                
                // Offset the object slightly forward from the controller
                targetPosition.copy(data.controller.position);
                targetPosition.add(new THREE.Vector3(0, 0, -0.2).applyQuaternion(data.controller.quaternion));
                
                // Smooth movement
                data.object.position.lerp(targetPosition, 0.1);
                data.object.quaternion.slerp(data.controller.quaternion, 0.1);
                
                // Add slight oscillation for visual feedback
                const oscillation = Math.sin(time * 0.005) * 0.02;
                data.object.position.y += oscillation;
            }
        });

        // Update hand-grabbed objects
        this.handGrabbedObjects.forEach((data, handedness) => {
            if (data.object && data.handPosition) {
                // Smooth follow hand position
                data.object.position.lerp(data.handPosition, 0.15);
                // Add gentle rotation
                data.object.rotation.y += 0.02;
            }
        });
    }

    onSelectStart(controllerId) {
        const controllers = this.controllerManager.controllers;
        if (!controllers[controllerId]) return;

        const controller = controllers[controllerId].controller;
        
        // Enhanced raycasting setup
        const tempMatrix = new THREE.Matrix4();
        tempMatrix.identity().extractRotation(controller.matrixWorld);
        
        this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
        this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
        
        const intersects = this.raycaster.intersectObjects(this.objects.filter(obj => !this.isObjectGrabbed(obj)));

        if (intersects.length > 0) {
            const selectedObject = intersects[0].object;
            
            // Store selection with enhanced data
            this.selectedObjects.set(controllerId, {
                object: selectedObject,
                controller: controller,
                originalParent: selectedObject.parent,
                originalPosition: selectedObject.position.clone(),
                originalScale: selectedObject.scale.clone(),
                grabTime: Date.now()
            });

            // Enhanced visual feedback
            selectedObject.material = selectedObject.material.clone(); // Clone to avoid affecting other objects
            selectedObject.material.emissive.setHex(0x444444);
            selectedObject.scale.multiplyScalar(1.1); // Slightly enlarge
            
            // Add glow effect
            const glowMaterial = selectedObject.material.clone();
            glowMaterial.transparent = true;
            glowMaterial.opacity = 0.3;
            const glowMesh = new THREE.Mesh(selectedObject.geometry, glowMaterial);
            glowMesh.scale.multiplyScalar(1.2);
            selectedObject.add(glowMesh);
            selectedObject.userData.glowMesh = glowMesh;
            
            // Enhanced haptic feedback
            this.triggerHapticFeedback(controller, 0.8, 150);

            console.log(`Selected object: ${selectedObject.userData.id} with controller ${controllerId}`);
            
            // Dispatch debug event
            document.dispatchEvent(new CustomEvent('debugInput', {
                detail: { 
                    type: 'select', 
                    controllerId, 
                    objectId: selectedObject.userData.id,
                    timestamp: Date.now()
                }
            }));
        } else {
            console.log(`Controller ${controllerId} select start - no object hit`);
        }
    }

    onSelectEnd(controllerId) {
        const selection = this.selectedObjects.get(controllerId);
        if (selection) {
            // Enhanced visual cleanup
            selection.object.material.emissive.setHex(0x000000);
            selection.object.scale.copy(selection.originalScale);
            
            // Remove glow effect
            if (selection.object.userData.glowMesh) {
                selection.object.remove(selection.object.userData.glowMesh);
                delete selection.object.userData.glowMesh;
            }
            
            // Gentle release haptic
            this.triggerHapticFeedback(selection.controller, 0.3, 50);
            
            // Clear selection
            this.selectedObjects.delete(controllerId);
            
            console.log(`Released object: ${selection.object.userData.id} from controller ${controllerId}`);
        }
    }

    onHandPinchStart(handedness, position) {
        // Find nearest grabbable object to pinch position
        let nearestObject = null;
        let nearestDistance = Infinity;

        this.objects.forEach(obj => {
            if (this.isObjectGrabbed(obj)) return; // Skip already grabbed objects
            
            const distance = obj.position.distanceTo(position);
            if (distance < nearestDistance && distance < this.grabDistance) {
                nearestDistance = distance;
                nearestObject = obj;
            }
        });

        if (nearestObject) {
            // Store hand grab data
            this.handGrabbedObjects.set(handedness, {
                object: nearestObject,
                handPosition: position.clone(),
                originalScale: nearestObject.scale.clone(),
                grabTime: Date.now()
            });

            // Visual feedback for hand grab
            nearestObject.material = nearestObject.material.clone();
            nearestObject.material.emissive.setHex(0x222244);
            nearestObject.scale.multiplyScalar(0.9); // Slightly shrink for hand grab
            
            console.log(`Hand ${handedness} grabbed object: ${nearestObject.userData.id}`);
            
            // Dispatch debug event
            document.dispatchEvent(new CustomEvent('debugInput', {
                detail: { 
                    type: 'hand_grab', 
                    handedness, 
                    objectId: nearestObject.userData.id,
                    timestamp: Date.now()
                }
            }));
        }
    }

    onHandPinchEnd(handedness) {
        const handGrab = this.handGrabbedObjects.get(handedness);
        if (handGrab) {
            // Reset visual feedback
            handGrab.object.material.emissive.setHex(0x000000);
            handGrab.object.scale.copy(handGrab.originalScale);
            
            // Clear hand grab
            this.handGrabbedObjects.delete(handedness);
            
            console.log(`Hand ${handedness} released object: ${handGrab.object.userData.id}`);
        }
    }

    onPinchInteraction(position, handedness) {
        // Update hand position for currently grabbed objects
        const handGrab = this.handGrabbedObjects.get(handedness);
        if (handGrab) {
            handGrab.handPosition = position.clone();
            return;
        }

        // Find nearest object to pinch position for new grabs
        let nearestObject = null;
        let nearestDistance = Infinity;

        this.objects.forEach(obj => {
            if (this.isObjectGrabbed(obj)) return;
            
            const distance = obj.position.distanceTo(position);
            if (distance < nearestDistance && distance < 0.5) {
                nearestDistance = distance;
                nearestObject = obj;
            }
        });

        if (nearestObject) {
            // Scale effect on pinch
            nearestObject.scale.setScalar(1.2);
            setTimeout(() => {
                if (!this.isObjectGrabbed(nearestObject)) {
                    nearestObject.scale.setScalar(1.0);
                }
            }, 200);
            
            console.log(`Pinch interaction with object: ${nearestObject.userData.id}`);
        }
    }

    isObjectGrabbed(object) {
        // Check if object is grabbed by controller
        for (let [controllerId, selection] of this.selectedObjects) {
            if (selection.object === object) return true;
        }
        
        // Check if object is grabbed by hand
        for (let [handedness, handGrab] of this.handGrabbedObjects) {
            if (handGrab.object === object) return true;
        }
        
        return false;
    }

    triggerHapticFeedback(controller, intensity = 0.5, duration = 100) {
        if (controller && controller.gamepad && controller.gamepad.hapticActuators && controller.gamepad.hapticActuators.length > 0) {
            try {
                controller.gamepad.hapticActuators[0].pulse(intensity, duration);
            } catch (error) {
                console.warn('Haptic feedback failed:', error);
            }
        }
    }

    changeRandomObjectColor() {
        const randomIndex = Math.floor(Math.random() * this.objects.length);
        const object = this.objects[randomIndex];
        
        const colors = [0xff6b6b, 0x4ecdc4, 0x45b7d1, 0xf9ca24, 0xf0932b, 0xeb4d4b, 0x6c5ce7, 0xa29bfe];
        const randomColor = colors[Math.floor(Math.random() * colors.length)];
        
        object.material.color.setHex(randomColor);
        
        // Add a brief glow effect
        object.material.emissive.setHex(0x111111);
        setTimeout(() => {
            object.material.emissive.setHex(0x000000);
        }, 200);
    }
}