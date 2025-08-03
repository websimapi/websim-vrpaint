import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';

export class SceneManager {
    constructor() {
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.controllers = [];
        this.hands = [];
    }

    setupScene() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x1a1a2e);

        this.camera = new THREE.PerspectiveCamera(
            70, 
            window.innerWidth / window.innerHeight, 
            0.01, 
            100
        );

        this.renderer = new THREE.WebGLRenderer({ 
            antialias: true,
            alpha: true 
        });
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.xr.enabled = true;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.2;
        
        document.body.appendChild(this.renderer.domElement);
    }

    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0x404040, 0.4);
        this.scene.add(ambientLight);

        // Main light
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(5, 10, 5);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.1;
        directionalLight.shadow.camera.far = 50;
        directionalLight.shadow.camera.left = -10;
        directionalLight.shadow.camera.right = 10;
        directionalLight.shadow.camera.top = 10;
        directionalLight.shadow.camera.bottom = -10;
        this.scene.add(directionalLight);

        // Point lights for atmosphere
        const pointLight1 = new THREE.PointLight(0xff4081, 0.5, 10);
        pointLight1.position.set(-3, 2, -2);
        this.scene.add(pointLight1);

        const pointLight2 = new THREE.PointLight(0x40c4ff, 0.5, 10);
        pointLight2.position.set(3, 2, -2);
        this.scene.add(pointLight2);
    }

    setupEnvironment() {
        // Floor
        const floorGeometry = new THREE.PlaneGeometry(20, 20);
        const floorMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x333333,
            roughness: 0.8,
            metalness: 0.2 
        });
        const floor = new THREE.Mesh(floorGeometry, floorMaterial);
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        floor.userData = { climbable: false, type: 'floor', isGround: true };
        this.scene.add(floor);

        // Grid helper
        const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x444444);
        this.scene.add(gridHelper);
        
        // Add climbable walls and swing points for Gorilla Tag gameplay
        this.addClimbableStructures();
        this.addSwingPoints();
        
        // Collect all collision objects for movement controller
        this.setupCollisionObjects();
    }
    
    setupCollisionObjects() {
        const collisionObjects = [];
        
        // Recursively collect all meshes that should participate in collision
        this.scene.traverse((child) => {
            if (child.isMesh) {
                // Add objects marked as climbable, swingable, or ground
                if (child.userData.climbable || child.userData.swingable || 
                    child.userData.isGround || child.userData.type) {
                    collisionObjects.push(child);
                }
            }
        });
        
        // Store collision objects for external access
        this.collisionObjects = collisionObjects;
        console.log(`Collected ${collisionObjects.length} collision objects`);
    }
    
    getCollisionObjects() {
        return this.collisionObjects || [];
    }
    
    addClimbableStructures() {
        // Add walls that can be climbed
        const wallGeometry = new THREE.BoxGeometry(0.5, 6, 8);
        const wallMaterial = new THREE.MeshStandardMaterial({ 
            color: 0x555555,
            roughness: 0.9,
            metalness: 0.1 
        });
        
        // Left wall
        const leftWall = new THREE.Mesh(wallGeometry, wallMaterial);
        leftWall.position.set(-5, 3, 0);
        leftWall.castShadow = true;
        leftWall.receiveShadow = true;
        leftWall.userData = { climbable: true, type: 'wall' };
        this.scene.add(leftWall);
        
        // Right wall
        const rightWall = new THREE.Mesh(wallGeometry, wallMaterial);
        rightWall.position.set(5, 3, 0);
        rightWall.castShadow = true;
        rightWall.receiveShadow = true;
        rightWall.userData = { climbable: true, type: 'wall' };
        this.scene.add(rightWall);
        
        // Add climbing holds/ledges
        for (let i = 0; i < 8; i++) {
            const holdGeometry = new THREE.BoxGeometry(0.3, 0.1, 0.3);
            const holdMaterial = new THREE.MeshStandardMaterial({ 
                color: 0x4ecdc4,
                roughness: 0.6,
                metalness: 0.3 
            });
            const hold = new THREE.Mesh(holdGeometry, holdMaterial);
            
            const angle = (i / 8) * Math.PI * 2;
            hold.position.x = Math.cos(angle) * 6;
            hold.position.y = 1.5 + Math.random() * 3;
            hold.position.z = Math.sin(angle) * 6;
            
            hold.castShadow = true;
            hold.userData = { climbable: true, type: 'hold' };
            this.scene.add(hold);
        }
    }
    
    addSwingPoints() {
        // Add hanging bars and swing points
        for (let i = 0; i < 6; i++) {
            // Support pillars
            const pillarGeometry = new THREE.CylinderGeometry(0.1, 0.1, 6);
            const pillarMaterial = new THREE.MeshStandardMaterial({ 
                color: 0x666666,
                roughness: 0.8,
                metalness: 0.2 
            });
            const pillar = new THREE.Mesh(pillarGeometry, pillarMaterial);
            
            const angle = (i / 6) * Math.PI * 2;
            pillar.position.x = Math.cos(angle) * 4;
            pillar.position.y = 3;
            pillar.position.z = Math.sin(angle) * 4;
            
            pillar.castShadow = true;
            pillar.receiveShadow = true;
            this.scene.add(pillar);
            
            // Swing bars
            const barGeometry = new THREE.CylinderGeometry(0.05, 0.05, 2);
            const barMaterial = new THREE.MeshStandardMaterial({ 
                color: 0xff6b6b,
                roughness: 0.4,
                metalness: 0.6 
            });
            const bar = new THREE.Mesh(barGeometry, barMaterial);
            
            bar.position.copy(pillar.position);
            bar.position.y = 5.5;
            bar.rotation.z = Math.PI / 2;
            
            bar.castShadow = true;
            bar.userData = { swingable: true, type: 'bar' };
            this.scene.add(bar);
        }
        
        // Add floating platforms to swing between
        for (let i = 0; i < 4; i++) {
            const platformGeometry = new THREE.BoxGeometry(1.5, 0.2, 1.5);
            const platformMaterial = new THREE.MeshStandardMaterial({ 
                color: 0x45b7d1,
                roughness: 0.5,
                metalness: 0.3 
            });
            const platform = new THREE.Mesh(platformGeometry, platformMaterial);
            
            platform.position.x = (Math.random() - 0.5) * 8;
            platform.position.y = 2 + Math.random() * 3;
            platform.position.z = (Math.random() - 0.5) * 8;
            
            platform.castShadow = true;
            platform.receiveShadow = true;
            platform.userData = { climbable: true, type: 'platform' };
            this.scene.add(platform);
        }
    }

    setupControllers(onControllerEvent) {
        const controllerModelFactory = new XRControllerModelFactory();
        const handModelFactory = new XRHandModelFactory();

        for (let i = 0; i < 2; i++) {
            // Controller grip
            const controllerGrip = this.renderer.xr.getControllerGrip(i);
            controllerGrip.add(controllerModelFactory.createControllerModel(controllerGrip));
            this.scene.add(controllerGrip);

            // Controller for events
            const controller = this.renderer.xr.getController(i);
            this.setupControllerEvents(controller, i, onControllerEvent);
            this.scene.add(controller);

            // Add targeting ray
            const geometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, 0, -1)
            ]);
            const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
                color: 0x00ffff,
                transparent: true,
                opacity: 0.7
            }));
            line.scale.z = 5;
            controller.add(line);

            this.controllers.push({
                grip: controllerGrip,
                controller: controller,
                line: line,
                id: i
            });

            // Hand tracking
            const hand = this.renderer.xr.getHand(i);
            hand.add(handModelFactory.createHandModel(hand));
            this.scene.add(hand);
            this.hands.push(hand);
        }
    }

    setupControllerEvents(controller, index, onControllerEvent) {
        const timestamp = () => Date.now();
        
        controller.addEventListener('selectstart', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SELECT START EVENT:`, {
                controllerId: index,
                event: event,
                controller: controller,
                position: controller.position,
                quaternion: controller.quaternion
            });
            if (onControllerEvent) onControllerEvent('selectstart', index, event);
        });

        controller.addEventListener('selectend', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SELECT END EVENT:`, {
                controllerId: index,
                event: event
            });
            if (onControllerEvent) onControllerEvent('selectend', index, event);
        });

        controller.addEventListener('squeezestart', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SQUEEZE START EVENT:`, {
                controllerId: index,
                event: event
            });
            if (onControllerEvent) onControllerEvent('squeezestart', index, event);
        });

        controller.addEventListener('squeezeend', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SQUEEZE END EVENT:`, {
                controllerId: index,
                event: event
            });
            if (onControllerEvent) onControllerEvent('squeezeend', index, event);
        });

        // Add more event listeners for debugging
        controller.addEventListener('connected', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} CONNECTED:`, {
                controllerId: index,
                event: event,
                inputSource: event.data
            });
        });

        controller.addEventListener('disconnected', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} DISCONNECTED:`, {
                controllerId: index,
                event: event
            });
        });
    }

    getScene() {
        return this.scene;
    }

    getCamera() {
        return this.camera;
    }

    getRenderer() {
        return this.renderer;
    }

    getControllers() {
        return this.controllers;
    }

    getHands() {
        return this.hands;
    }
}