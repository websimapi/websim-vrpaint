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
        
        // Better background for desktop viewing
        this.scene.background = new THREE.Color(0x505050);

        this.camera = new THREE.PerspectiveCamera(
            75, // Wider FOV for better desktop experience
            window.innerWidth / window.innerHeight, 
            0.01, 
            100
        );

        // Minimal renderer settings to prevent artifacts
        this.renderer = new THREE.WebGLRenderer({ 
            antialias: true,
            alpha: false,
            powerPreference: "high-performance"
        });
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.xr.enabled = true;
        
        // Minimal renderer settings
        this.renderer.shadowMap.enabled = false;
        this.renderer.autoClear = true;
        
        // Add resize handler
        window.addEventListener('resize', () => {
            this.camera.aspect = window.innerWidth / window.innerHeight;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(window.innerWidth, window.innerHeight);
        });
        
        document.body.appendChild(this.renderer.domElement);
    }

    setupLighting() {
        // Brighter ambient light for better desktop visibility
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
        this.scene.add(ambientLight);
        
        // Add a directional light for better depth perception
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5);
        directionalLight.position.set(5, 10, 5);
        this.scene.add(directionalLight);
    }

    setupEnvironment() {
        // Add a simple ground plane for reference
        const groundGeometry = new THREE.PlaneGeometry(10, 10);
        const groundMaterial = new THREE.MeshBasicMaterial({ 
            color: 0x404040,
            transparent: true,
            opacity: 0.5
        });
        const ground = new THREE.Mesh(groundGeometry, groundMaterial);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = 0;
        this.scene.add(ground);
        
        // Add a grid for better spatial reference
        const gridHelper = new THREE.GridHelper(10, 20, 0x606060, 0x404040);
        gridHelper.position.y = 0.01; // Slightly above ground to prevent z-fighting
        this.scene.add(gridHelper);
        
        this.scene.background = new THREE.Color(0x505050);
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

            // Temporarily remove controller rays to eliminate potential artifact source
            // const geometry = new THREE.BufferGeometry().setFromPoints([
            //     new THREE.Vector3(0, 0, 0),
            //     new THREE.Vector3(0, 0, -1)
            // ]);
            // const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
            //     color: 0x00ff00,
            //     transparent: false,
            //     opacity: 1.0,
            //     depthTest: true,
            //     depthWrite: true
            // }));
            // line.scale.z = 3;
            // controller.add(line);

            this.controllers.push({
                grip: controllerGrip,
                controller: controller,
                line: null, // No line for now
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