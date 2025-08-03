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
        
        // Terrain properties
        this.terrainSize = 100;
        this.terrainResolution = 128;
        this.terrain = null;
        
        this.createOptimizedTerrain();
        this.setupEventListeners();
    }

    createOptimizedTerrain() {
        // Create heightmap-based terrain
        const geometry = new THREE.PlaneGeometry(
            this.terrainSize, 
            this.terrainSize, 
            this.terrainResolution - 1, 
            this.terrainResolution - 1
        );
        
        // Generate height data
        const vertices = geometry.attributes.position.array;
        const heights = [];
        
        for (let i = 0; i < vertices.length; i += 3) {
            const x = vertices[i];
            const z = vertices[i + 2];
            
            // Multi-octave noise for natural terrain
            let height = 0;
            height += this.noise(x * 0.01, z * 0.01) * 8;
            height += this.noise(x * 0.02, z * 0.02) * 4;
            height += this.noise(x * 0.05, z * 0.05) * 2;
            height += this.noise(x * 0.1, z * 0.1) * 1;
            
            vertices[i + 1] = height;
            heights.push(height);
        }
        
        // Update normals for proper lighting
        geometry.computeVertexNormals();
        
        // Create terrain material with multiple textures
        const textureLoader = new THREE.TextureLoader();
        
        // Create procedural textures
        const grassTexture = this.createProceduralTexture('#4a7c59', '#6b8e23');
        const rockTexture = this.createProceduralTexture('#696969', '#2f2f2f');
        const snowTexture = this.createProceduralTexture('#f8f8ff', '#e6e6fa');
        
        grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
        rockTexture.wrapS = rockTexture.wrapT = THREE.RepeatWrapping;
        snowTexture.wrapS = snowTexture.wrapT = THREE.RepeatWrapping;
        
        grassTexture.repeat.set(32, 32);
        rockTexture.repeat.set(16, 16);
        snowTexture.repeat.set(8, 8);
        
        const material = new THREE.MeshStandardMaterial({
            map: grassTexture,
            roughness: 0.8,
            metalness: 0.1
        });
        
        this.terrain = new THREE.Mesh(geometry, material);
        this.terrain.rotation.x = -Math.PI / 2;
        this.terrain.receiveShadow = true;
        this.terrain.userData = { isInteractive: false, isTerrain: true };
        
        this.scene.add(this.terrain);
        
        // Add some interactive elements on the terrain
        this.createTerrainFeatures();
    }
    
    createTerrainFeatures() {
        // Create interactive rocks scattered on terrain
        const rockGeometry = new THREE.DodecahedronGeometry(0.5, 1);
        const rockColors = [0x696969, 0x2f4f4f, 0x708090, 0x2e2e2e];
        
        for (let i = 0; i < 12; i++) {
            const material = new THREE.MeshStandardMaterial({ 
                color: rockColors[Math.floor(Math.random() * rockColors.length)],
                roughness: 0.9,
                metalness: 0.1
            });
            const rock = new THREE.Mesh(rockGeometry, material);
            
            // Random position
            const x = (Math.random() - 0.5) * 80;
            const z = (Math.random() - 0.5) * 80;
            const y = this.getTerrainHeight(x, z) + 0.5;
            
            rock.position.set(x, y, z);
            rock.rotation.set(
                Math.random() * Math.PI,
                Math.random() * Math.PI,
                Math.random() * Math.PI
            );
            rock.scale.setScalar(0.5 + Math.random() * 0.8);
            
            rock.castShadow = true;
            rock.receiveShadow = true;
            rock.userData = { 
                originalPosition: rock.position.clone(),
                isInteractive: true,
                id: `rock_${i}`,
                type: 'rock'
            };
            
            this.scene.add(rock);
            this.objects.push(rock);
        }
        
        // Create glowing crystals
        const crystalGeometry = new THREE.OctahedronGeometry(0.3, 0);
        const crystalColors = [0x00ffff, 0xff00ff, 0xffff00, 0x00ff00];
        
        for (let i = 0; i < 6; i++) {
            const color = crystalColors[Math.floor(Math.random() * crystalColors.length)];
            const material = new THREE.MeshStandardMaterial({ 
                color: color,
                emissive: new THREE.Color(color).multiplyScalar(0.3),
                transparent: true,
                opacity: 0.8,
                roughness: 0.1,
                metalness: 0.3
            });
            const crystal = new THREE.Mesh(crystalGeometry, material);
            
            const x = (Math.random() - 0.5) * 60;
            const z = (Math.random() - 0.5) * 60;
            const y = this.getTerrainHeight(x, z) + 0.8;
            
            crystal.position.set(x, y, z);
            crystal.rotation.y = Math.random() * Math.PI * 2;
            
            crystal.castShadow = true;
            crystal.userData = { 
                originalPosition: crystal.position.clone(),
                isInteractive: true,
                id: `crystal_${i}`,
                type: 'crystal',
                floating: true,
                floatSpeed: 0.5 + Math.random() * 0.5
            };
            
            // Add point light for glow effect
            const light = new THREE.PointLight(color, 0.5, 3);
            light.position.copy(crystal.position);
            this.scene.add(light);
            crystal.userData.light = light;
            
            this.scene.add(crystal);
            this.objects.push(crystal);
        }
    }
    
    createProceduralTexture(color1, color2) {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const ctx = canvas.getContext('2d');
        
        // Create noise pattern
        const imageData = ctx.createImageData(64, 64);
        const data = imageData.data;
        
        for (let i = 0; i < data.length; i += 4) {
            const noise = Math.random();
            const color = noise > 0.5 ? this.hexToRgb(color1) : this.hexToRgb(color2);
            data[i] = color.r;
            data[i + 1] = color.g;
            data[i + 2] = color.b;
            data[i + 3] = 255;
        }
        
        ctx.putImageData(imageData, 0, 0);
        
        const texture = new THREE.CanvasTexture(canvas);
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        return texture;
    }
    
    hexToRgb(hex) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? {
            r: parseInt(result[1], 16),
            g: parseInt(result[2], 16),
            b: parseInt(result[3], 16)
        } : { r: 0, g: 0, b: 0 };
    }
    
    noise(x, y) {
        // Simple noise function
        return (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 - 0.5;
    }
    
    getTerrainHeight(x, z) {
        if (!this.terrain) return 0;
        
        // Simple height calculation - in a real implementation you'd raycast against terrain
        let height = 0;
        height += this.noise(x * 0.01, z * 0.01) * 8;
        height += this.noise(x * 0.02, z * 0.02) * 4;
        height += this.noise(x * 0.05, z * 0.05) * 2;
        height += this.noise(x * 0.1, z * 0.1) * 1;
        return height;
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
        // Animate floating crystals
        this.objects.forEach(obj => {
            if (obj.userData.floating && !this.isObjectGrabbed(obj)) {
                obj.position.y = obj.userData.originalPosition.y + 
                    Math.sin(time * 0.001 * obj.userData.floatSpeed) * 0.3;
                obj.rotation.y += 0.01;
                
                // Update light position if it has one
                if (obj.userData.light) {
                    obj.userData.light.position.copy(obj.position);
                }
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
        if (this.objects.length === 0) return;
        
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