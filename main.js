import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { VRControllerManager } from './vrControllerManager.js';
import { InteractiveObjects } from './interactiveObjects.js';
import { HandTracking } from './handTracking.js';

class VRDemo {
    constructor() {
        this.camera = null;
        this.scene = null;
        this.renderer = null;
        this.controllers = [];
        this.hands = [];
        
        this.controllerManager = null;
        this.interactiveObjects = null;
        this.handTracking = null;
        
        this.init();
    }

    init() {
        this.setupScene();
        this.setupLighting();
        this.setupControllers();
        this.setupEnvironment();
        this.setupVR();
        this.checkWebXRSupport();
        
        // Initialize modules
        this.controllerManager = new VRControllerManager(this.controllers);
        this.interactiveObjects = new InteractiveObjects(this.scene, this.controllerManager);
        this.handTracking = new HandTracking();
        
        this.renderer.setAnimationLoop((time, frame) => this.render(time, frame));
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

    setupControllers() {
        const controllerModelFactory = new XRControllerModelFactory();
        const handModelFactory = new XRHandModelFactory();

        for (let i = 0; i < 2; i++) {
            // Controller grip
            const controllerGrip = this.renderer.xr.getControllerGrip(i);
            controllerGrip.add(controllerModelFactory.createControllerModel(controllerGrip));
            this.scene.add(controllerGrip);

            // Controller for events
            const controller = this.renderer.xr.getController(i);
            this.setupControllerEvents(controller, i);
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

    setupControllerEvents(controller, index) {
        controller.addEventListener('selectstart', () => {
            console.log(`Controller ${index} trigger pressed`);
            this.interactiveObjects.onSelectStart(index);
        });

        controller.addEventListener('selectend', () => {
            console.log(`Controller ${index} trigger released`);
            this.interactiveObjects.onSelectEnd(index);
        });

        controller.addEventListener('squeezestart', () => {
            console.log(`Controller ${index} grip pressed`);
        });

        controller.addEventListener('squeezeend', () => {
            console.log(`Controller ${index} grip released`);
        });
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
        this.scene.add(floor);

        // Grid helper
        const gridHelper = new THREE.GridHelper(20, 20, 0x444444, 0x444444);
        this.scene.add(gridHelper);
    }

    setupVR() {
        const vrButton = VRButton.createButton(this.renderer);
        document.body.appendChild(vrButton);
    }

    checkWebXRSupport() {
        const statusEl = document.getElementById('status');
        
        if ('xr' in navigator) {
            navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
                if (supported) {
                    statusEl.textContent = 'WebXR VR supported';
                    statusEl.className = 'supported';
                } else {
                    statusEl.textContent = 'WebXR VR not supported';
                    statusEl.className = 'not-supported';
                }
            });
        } else {
            statusEl.textContent = 'WebXR not available';
            statusEl.className = 'not-supported';
        }
    }

    render(time, frame) {
        if (frame) {
            // Update controller manager
            this.controllerManager.update(frame, this.renderer.xr);
            
            // Update interactive objects
            this.interactiveObjects.update(time);
            
            // Update hand tracking
            this.handTracking.update(frame, this.renderer.xr, this.interactiveObjects);
        }

        this.renderer.render(this.scene, this.camera);
    }
}

// Initialize the demo
new VRDemo();

