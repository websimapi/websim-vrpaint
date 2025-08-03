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
        
        // Use solid black background to prevent any blending artifacts
        this.scene.background = new THREE.Color(0x000000);

        this.camera = new THREE.PerspectiveCamera(
            70, 
            window.innerWidth / window.innerHeight, 
            0.01, // Very close near plane for VR precision
            1000
        );

        this.renderer = new THREE.WebGLRenderer({ 
            antialias: false, // Disable antialiasing to prevent VR artifacts
            alpha: false,
            logarithmicDepthBuffer: true, // Enable for better depth precision in VR
            powerPreference: "high-performance"
        });
        this.renderer.setPixelRatio(1); // Force 1:1 pixel ratio to prevent scaling artifacts
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.xr.enabled = true;
        
        // VR-optimized renderer settings
        this.renderer.shadowMap.enabled = false;
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.autoClear = true;
        this.renderer.sortObjects = false; // Disable sorting to prevent artifacts
        
        // Force clear color to prevent any background artifacts
        this.renderer.setClearColor(0x000000, 1.0);
        
        document.body.appendChild(this.renderer.domElement);
    }

    setupLighting() {
        // Single bright ambient light - no directional lights to prevent shadow artifacts
        const ambientLight = new THREE.AmbientLight(0x404040, 2.0);
        this.scene.add(ambientLight);
    }

    setupEnvironment() {
        // Solid black background - no fog or other effects
        this.scene.background = new THREE.Color(0x000000);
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

            // Simplified solid ray - no transparency to prevent artifacts
            const geometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, 0, -1)
            ]);
            const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
                color: 0x00ff00,
                transparent: false, // Remove transparency
                opacity: 1.0,
                depthTest: true,
                depthWrite: true
            }));
            line.scale.z = 3; // Shorter ray
            line.renderOrder = -1; // Render before other objects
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