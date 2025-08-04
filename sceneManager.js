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

        window.sceneManager = this;
    }

    setupScene() {
        this.scene = new THREE.Scene();
        
        // Set a more neutral background color for better visibility
        this.scene.background = new THREE.Color(0x404040);

        this.camera = new THREE.PerspectiveCamera(
            70, 
            window.innerWidth / window.innerHeight, 
            0.1, // Standard near plane
            100 // Reduced far plane
        );

        // Position camera for better desktop view
        this.camera.position.set(0, 1.6, 3);

        // Minimal renderer settings to prevent artifacts
        this.renderer = new THREE.WebGLRenderer({ 
            antialias: true, // Re-enable for cleaner rendering
            alpha: false,
            powerPreference: "high-performance"
        });
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.xr.enabled = true;
        
        // Minimal renderer settings
        this.renderer.shadowMap.enabled = false;
        this.renderer.autoClear = true;
        
        // Ensure canvas styling
        this.renderer.domElement.style.display = 'block';
        this.renderer.domElement.style.position = 'fixed';
        this.renderer.domElement.style.top = '0';
        this.renderer.domElement.style.left = '0';
        this.renderer.domElement.style.zIndex = '1';
        
        document.body.appendChild(this.renderer.domElement);
    }

    setupLighting() {
        // Single ambient light only
        const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
        this.scene.add(ambientLight);
    }

    setupEnvironment() {
        // Set background color - darker gray for better contrast
        this.scene.background = new THREE.Color(0x404040);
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
                id: i,
                handedness: null // will be set on 'connected' event
            });

            // Hand tracking
            const hand = this.renderer.xr.getHand(i);
            hand.add(handModelFactory.createHandModel(hand));
            this.scene.add(hand);
            this.hands.push(hand);
        }
        
        // Add a small delay to ensure controllers are properly initialized
        setTimeout(() => {
            console.log('Controllers setup completed, checking for available controllers...');
            this.logControllerStatus();
        }, 1000);
    }

    logControllerStatus() {
        console.log('Controller status check:', {
            controllersCount: this.controllers.length,
            handsCount: this.hands.length,
            controllers: this.controllers.map(c => ({
                id: c.id,
                handedness: c.handedness,
                hasGrip: !!c.grip,
                hasController: !!c.controller
            }))
        });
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
            // Set handedness on our controller object
            const controllerData = this.controllers.find(c => c.id === index);
            if (controllerData) {
                controllerData.handedness = event.data.handedness;
            }
        });

        controller.addEventListener('disconnected', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} DISCONNECTED:`, {
                controllerId: index,
                event: event
            });
            // Clear handedness
            const controllerData = this.controllers.find(c => c.id === index);
            if (controllerData) {
                controllerData.handedness = null;
            }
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