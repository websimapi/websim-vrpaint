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
        this.controllersInitialized = false;
        this.initializationDelay = null;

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

        // Pre-create controller objects but don't add models yet
        for (let i = 0; i < 2; i++) {
            // Controller grip
            const controllerGrip = this.renderer.xr.getControllerGrip(i);
            this.scene.add(controllerGrip);

            // Controller for events
            const controller = this.renderer.xr.getController(i);
            this.setupControllerEvents(controller, i, onControllerEvent);
            this.scene.add(controller);

            this.controllers.push({
                grip: controllerGrip,
                controller: controller,
                line: null,
                id: i,
                handedness: null,
                modelFactory: controllerModelFactory,
                initialized: false
            });

            // Hand tracking
            const hand = this.renderer.xr.getHand(i);
            this.scene.add(hand);
            this.hands.push({ hand, modelFactory: handModelFactory, initialized: false });
        }

        // Listen for inputsourceschange event to handle Quest 2 controller hibernation
        this.setupInputSourceChangeListener();
    }

    setupInputSourceChangeListener() {
        // Add listener when XR session starts
        this.renderer.xr.addEventListener('sessionstart', () => {
            const session = this.renderer.xr.getSession();
            if (session) {
                console.log('[QUEST2 FIX] VR session started, setting up inputsourceschange listener');
                
                session.addEventListener('inputsourceschange', (event) => {
                    console.log('[QUEST2 FIX] inputsourceschange event fired:', {
                        added: event.added.length,
                        removed: event.removed.length,
                        totalInputSources: session.inputSources.length
                    });
                    
                    // Initialize controllers for newly added input sources
                    event.added.forEach(inputSource => {
                        this.initializeInputSource(inputSource);
                    });
                    
                    // Handle removed input sources
                    event.removed.forEach(inputSource => {
                        console.log('[QUEST2 FIX] Input source removed:', inputSource.handedness);
                    });
                });

                // Add a small delay before checking for existing input sources
                // This helps with Quest 2 controller hibernation issues
                if (this.initializationDelay) {
                    clearTimeout(this.initializationDelay);
                }
                
                this.initializationDelay = setTimeout(() => {
                    console.log('[QUEST2 FIX] Checking for existing input sources after delay');
                    this.checkAndInitializeExistingInputSources(session);
                }, 1000); // 1 second delay as recommended
            }
        });
    }

    checkAndInitializeExistingInputSources(session) {
        console.log('[QUEST2 FIX] Checking existing input sources:', session.inputSources.length);
        
        for (const inputSource of session.inputSources) {
            this.initializeInputSource(inputSource);
        }
        
        if (session.inputSources.length === 0) {
            console.log('[QUEST2 FIX] No input sources found. User may need to press Oculus/Menu button to wake controllers.');
        }
    }

    initializeInputSource(inputSource) {
        console.log('[QUEST2 FIX] Initializing input source:', {
            handedness: inputSource.handedness,
            targetRayMode: inputSource.targetRayMode,
            hasGamepad: !!inputSource.gamepad,
            hasHand: !!inputSource.hand
        });

        // Find corresponding controller by checking connected events or by index
        const controllerIndex = inputSource.handedness === 'left' ? 0 : 1;
        const controllerData = this.controllers[controllerIndex];
        
        if (controllerData && !controllerData.initialized) {
            // Add controller model if it has gamepad
            if (inputSource.gamepad) {
                const controllerModel = controllerData.modelFactory.createControllerModel(controllerData.grip);
                controllerData.grip.add(controllerModel);
                controllerData.initialized = true;
                console.log('[QUEST2 FIX] Controller model added for', inputSource.handedness);
            }
            
            // Set handedness
            controllerData.handedness = inputSource.handedness;
        }

        // Initialize hand model if available
        if (inputSource.hand) {
            const handData = this.hands[controllerIndex];
            if (handData && !handData.initialized) {
                const handModel = handData.modelFactory.createHandModel(handData.hand);
                handData.hand.add(handModel);
                handData.initialized = true;
                console.log('[QUEST2 FIX] Hand model added for', inputSource.handedness);
            }
        }
    }

    // Add method to poll input sources during render loop
    pollInputSources() {
        const session = this.renderer.xr.getSession();
        if (!session) return;

        // Check if we have uninitialized input sources
        for (const inputSource of session.inputSources) {
            const controllerIndex = inputSource.handedness === 'left' ? 0 : 1;
            const controllerData = this.controllers[controllerIndex];
            
            if (controllerData && !controllerData.initialized && inputSource.gamepad) {
                this.initializeInputSource(inputSource);
            }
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