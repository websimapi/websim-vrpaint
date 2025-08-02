import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        this.selectedObjects = new Map();
        this.raycaster = new THREE.Raycaster();
        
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
                id: i
            };
            
            this.scene.add(cube);
            this.objects.push(cube);
        }

        // Create floating spheres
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
            sphere.position.y = 2 + Math.random() * 2;
            sphere.position.z = (Math.random() - 0.5) * 4;
            
            sphere.userData = {
                originalPosition: sphere.position.clone(),
                isInteractive: true,
                floating: true,
                floatSpeed: 0.5 + Math.random() * 0.5,
                id: `sphere_${i}`
            };
            
            this.scene.add(sphere);
            this.objects.push(sphere);
        }
    }

    setupEventListeners() {
        document.addEventListener('vrColorChange', (event) => {
            this.changeRandomObjectColor();
        });
    }

    update(time) {
        // Animate floating objects
        this.objects.forEach(obj => {
            if (obj.userData.floating) {
                obj.position.y = obj.userData.originalPosition.y + 
                    Math.sin(time * 0.001 * obj.userData.floatSpeed) * 0.5;
                obj.rotation.y += 0.01;
            }
        });

        // Update selected objects
        this.selectedObjects.forEach((data, controllerId) => {
            if (data.object && data.controller) {
                // Move object with controller
                data.object.position.copy(data.controller.position);
                data.object.quaternion.copy(data.controller.quaternion);
            }
        });
    }

    onSelectStart(controllerId) {
        const controller = this.controllerManager.controllers[controllerId];
        if (!controller) return;

        // Perform raycast - fix the raycaster setup
        const tempMatrix = new THREE.Matrix4();
        tempMatrix.identity().extractRotation(controller.controller.matrixWorld);
        
        this.raycaster.ray.origin.setFromMatrixPosition(controller.controller.matrixWorld);
        this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);
        
        const intersects = this.raycaster.intersectObjects(this.objects);

        if (intersects.length > 0) {
            const selectedObject = intersects[0].object;
            
            // Store selection
            this.selectedObjects.set(controllerId, {
                object: selectedObject,
                controller: controller.controller,
                originalParent: selectedObject.parent
            });

            // Visual feedback
            selectedObject.material.emissive.setHex(0x333333);
            
            // Haptic feedback
            if (controller.controller.gamepad && controller.controller.gamepad.hapticActuators) {
                controller.controller.gamepad.hapticActuators[0].pulse(0.7, 100);
            }

            console.log(`Selected object: ${selectedObject.userData.id}`);
            
            // Dispatch debug event
            document.dispatchEvent(new CustomEvent('debugInput', {
                detail: { 
                    type: 'select', 
                    controllerId, 
                    objectId: selectedObject.userData.id 
                }
            }));
        } else {
            console.log(`Controller ${controllerId} select start - no object hit`);
        }
    }

    onSelectEnd(controllerId) {
        const selection = this.selectedObjects.get(controllerId);
        if (selection) {
            // Reset visual feedback
            selection.object.material.emissive.setHex(0x000000);
            
            // Clear selection
            this.selectedObjects.delete(controllerId);
            
            console.log(`Released object: ${selection.object.userData.id}`);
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

    onPinchInteraction(position) {
        // Find nearest object to pinch position
        let nearestObject = null;
        let nearestDistance = Infinity;

        this.objects.forEach(obj => {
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
                nearestObject.scale.setScalar(1.0);
            }, 200);
            
            console.log(`Pinch interaction with object: ${nearestObject.userData.id}`);
        }
    }
}