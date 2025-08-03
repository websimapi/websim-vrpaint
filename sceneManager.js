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
        
        // Use a clearer background to prevent VR artifacts
        this.scene.background = new THREE.Color(0x87CEEB); // Sky blue
        
        // Remove fog to prevent VR rendering issues
        // this.scene.fog = new THREE.Fog(0x202020, 20, 100);

        this.camera = new THREE.PerspectiveCamera(
            70, 
            window.innerWidth / window.innerHeight, 
            0.1, // Increased near plane to prevent precision issues
            500  // Reduced far plane for better performance
        );

        this.renderer = new THREE.WebGLRenderer({ 
            antialias: true,
            alpha: false  // Disable alpha for better VR performance
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Cap pixel ratio for performance
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.xr.enabled = true;
        
        // Simplify renderer settings for VR optimization
        this.renderer.shadowMap.enabled = false; // Disable shadows to prevent artifacts
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        // Remove tone mapping that might cause artifacts
        // this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        // this.renderer.toneMappingExposure = 1.0;
        
        document.body.appendChild(this.renderer.domElement);
    }

    setupLighting() {
        // Brighter ambient light for better VR visibility
        const ambientLight = new THREE.AmbientLight(0x404040, 1.2);
        this.scene.add(ambientLight);

        // Simplified directional light without shadows
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(10, 20, 10);
        // Disable shadows to prevent VR artifacts
        directionalLight.castShadow = false;
        
        this.scene.add(directionalLight);
    }

    setupEnvironment() {
        // Use a clearer background color instead of dark gray to prevent VR artifacts
        this.scene.background = new THREE.Color(0x87CEEB); // Sky blue
        // Remove fog entirely as it can cause artifacts in VR
        // this.scene.fog = new THREE.Fog(0x202020, 20, 100);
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

            // Enhanced targeting ray with better visibility
            const geometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, 0, -1)
            ]);
            const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
                color: 0x00ff00, // Bright green instead of cyan
                transparent: true,
                opacity: 0.8,
                linewidth: 3 // Thicker line
            }));
            line.scale.z = 5; // Shorter ray to prevent artifacts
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