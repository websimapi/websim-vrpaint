import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { VRControllerManager } from './vrControllerManager.js';
import { InteractiveObjects } from './interactiveObjects.js';
import { HandTracking } from './handTracking.js';
import { DebugPanel } from './debugPanel.js';
import { SceneManager } from './sceneManager.js';
import { MultiplayerManager } from './multiplayerManager.js';

class VRDemo {
    constructor() {
        this.sceneManager = null;
        this.controllerManager = null;
        this.interactiveObjects = null;
        this.handTracking = null;
        this.debugPanel = null;
        this.multiplayerManager = null;
        
        // VR session management
        this.vrButtonCreated = false;
        this.isVRSessionActive = false;
        this.sessionInitialized = false;
        this.inputSourcesReady = false;
        this.initializationRetries = 0;
        this.maxInitializationRetries = 10;
        
        // Debug tracking
        this.lastInputTime = Date.now();
        this.lastFrameTime = 0;
        
        this.init();
    }

    async init() {
        // Initialize scene manager
        this.sceneManager = new SceneManager();
        this.sceneManager.setupScene();
        this.sceneManager.setupLighting();
        this.sceneManager.setupEnvironment();
        this.sceneManager.setupControllers((eventType, index, event) => {
            this.handleControllerEvent(eventType, index, event);
        });
        
        // Initialize other modules
        this.controllerManager = new VRControllerManager(this.sceneManager.getControllers());
        this.interactiveObjects = new InteractiveObjects(this.sceneManager.getScene(), this.controllerManager);
        this.handTracking = new HandTracking();
        this.debugPanel = new DebugPanel();
        
        // Initialize multiplayer
        this.multiplayerManager = new MultiplayerManager(
            this.sceneManager.getScene(),
            this.sceneManager.getCamera(),
            this.sceneManager.getRenderer(),
            this.interactiveObjects
        );
        await this.multiplayerManager.initialize();
        
        // Make hand tracker globally accessible for drawing
        window.handTracker = this.handTracking;
        
        // Check for WebXR support to conditionally show VR UI
        this.checkWebXRSupport();
        
        this.sceneManager.getRenderer().setAnimationLoop((time, frame) => this.render(time, frame));
    }

    handleControllerEvent(eventType, index, event) {
        switch (eventType) {
            case 'selectstart':
                // Only log since no interactive objects
                console.log(`Controller ${index} select start - no objects to interact with`);
                break;
            case 'selectend':
                console.log(`Controller ${index} select end`);
                break;
            case 'squeezestart':
            case 'squeezeend':
                // Handle squeeze events if needed
                break;
        }
    }

    setupVR() {
        // Prevent creating multiple VR buttons
        if (this.vrButtonCreated) {
            console.log('VR button already created, skipping...');
            return;
        }

        const renderer = this.sceneManager.getRenderer();
        
        // Check if there's already an active session
        if (renderer.xr.getSession()) {
            console.log('VR session already active, not creating new button');
            this.isVRSessionActive = true;
            return;
        }

        const vrButton = VRButton.createButton(renderer);
        document.body.appendChild(vrButton);
        this.vrButtonCreated = true;
        
        // Add session event listeners with proper initialization sequence
        renderer.xr.addEventListener('sessionstart', async () => {
            this.isVRSessionActive = true;
            this.sessionInitialized = false;
            this.inputSourcesReady = false;
            this.initializationRetries = 0;
            
            this.debugPanel.updateSessionStatus('VR Session Starting - Initializing Input Sources...');
            this.multiplayerManager.updateVRMode(true);
            this.handTracking.setVRMode(true);
            console.log('VR Session Started - Beginning initialization sequence');
            
            // Start input source initialization with delay
            setTimeout(() => {
                this.initializeInputSources();
            }, 500); // Give the session time to fully initialize
        });
        
        renderer.xr.addEventListener('sessionend', () => {
            this.isVRSessionActive = false;
            this.sessionInitialized = false;
            this.inputSourcesReady = false;
            this.debugPanel.updateSessionStatus('VR Session Ended');
            this.multiplayerManager.updateVRMode(false);
            this.handTracking.setVRMode(false);
            console.log('VR Session Ended');
        });
    }

    initializeInputSources() {
        const session = this.sceneManager.getRenderer().xr.getSession();
        if (!session) {
            console.log('No session available for input source initialization');
            return;
        }

        console.log(`Input source initialization attempt ${this.initializationRetries + 1}/${this.maxInitializationRetries}`);
        
        // Check if input sources are available
        const hasInputSources = session.inputSources && session.inputSources.length > 0;
        const hasControllers = Array.from(session.inputSources).some(source => source.gamepad);
        const hasHands = Array.from(session.inputSources).some(source => source.hand);
        
        console.log('Input source detection:', {
            totalSources: session.inputSources.length,
            hasControllers,
            hasHands,
            sources: Array.from(session.inputSources).map(source => ({
                handedness: source.handedness,
                hasGamepad: !!source.gamepad,
                hasHand: !!source.hand,
                targetRayMode: source.targetRayMode
            }))
        });

        if (hasInputSources && (hasControllers || hasHands)) {
            this.inputSourcesReady = true;
            this.sessionInitialized = true;
            this.debugPanel.updateSessionStatus('VR Session Active - Input Sources Ready');
            console.log('Input sources are ready!');
        } else {
            this.initializationRetries++;
            if (this.initializationRetries < this.maxInitializationRetries) {
                console.log(`Input sources not ready yet, retrying in 1 second (attempt ${this.initializationRetries}/${this.maxInitializationRetries})`);
                this.debugPanel.updateSessionStatus(`VR Session Active - Waiting for Input Sources (${this.initializationRetries}/${this.maxInitializationRetries})`);
                
                setTimeout(() => {
                    this.initializeInputSources();
                }, 1000);
            } else {
                console.log('Max initialization retries reached. Input sources may not be available.');
                this.debugPanel.updateSessionStatus('VR Session Active - Input Sources Timeout');
                this.sessionInitialized = true; // Allow the session to continue even without input sources
            }
        }
    }

    checkWebXRSupport() {
        const statusEl = document.getElementById('status');
        
        // Always setup desktop controls.
        this.multiplayerManager.setupDesktopControls();

        if ('xr' in navigator) {
            navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
                if (supported) {
                    statusEl.textContent = 'WebXR VR supported';
                    statusEl.className = 'supported';
                    // VR is supported, remove desktop-only class to show UI
                    document.body.classList.remove('desktop-only');
                    // Setup VR button for VR-capable users (with proper session management)
                    this.setupVR();
                } else {
                    statusEl.textContent = 'WebXR VR not supported. Desktop/Mobile mode enabled.';
                    statusEl.className = 'not-supported';
                    // Keep desktop-only class, UI remains hidden, but ensure canvas is visible
                    this.ensureCanvasVisible();
                }
            }).catch((error) => {
                console.error('Error checking WebXR support:', error);
                statusEl.textContent = 'Error checking VR support. Desktop/Mobile mode enabled.';
                statusEl.className = 'not-supported';
                this.ensureCanvasVisible();
            });
        } else {
            statusEl.textContent = 'WebXR not available. Desktop/Mobile mode enabled.';
            statusEl.className = 'not-supported';
            // Keep desktop-only class, UI remains hidden, but ensure canvas is visible
            this.ensureCanvasVisible();
        }
    }

    ensureCanvasVisible() {
        // Make sure the canvas is visible for desktop users
        const canvas = this.sceneManager.getRenderer().domElement;
        if (canvas) {
            canvas.style.display = 'block';
            canvas.style.position = 'fixed';
            canvas.style.top = '0';
            canvas.style.left = '0';
            canvas.style.width = '100vw';
            canvas.style.height = '100vh';
            canvas.style.zIndex = '1';
        }
    }

    render(time, frame) {
        // Calculate delta time
        const deltaTime = this.lastFrameTime > 0 ? (time - this.lastFrameTime) / 1000 : 0;
        this.lastFrameTime = time;

        if (frame && this.isVRSessionActive && this.sessionInitialized) {
            // Update debug panel
            this.debugPanel.update(frame, this.sceneManager.getRenderer().xr);
            
            // Only update controllers and hand tracking if input sources are ready
            if (this.inputSourcesReady) {
                // Update controller manager
                this.controllerManager.update(frame, this.sceneManager.getRenderer().xr);
                
                // Update hand tracking (for drawing only) - VR mode
                this.handTracking.update(frame, this.sceneManager.getRenderer().xr, this.interactiveObjects);
            }
            
            // Update interactive objects (including drawing)
            this.interactiveObjects.update(time);
            
            // Update player position for multiplayer
            const camera = this.sceneManager.getCamera();
            this.multiplayerManager.updatePlayerPosition(
                { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z }
            );
        } else {
            // Desktop/Mobile mode - still update multiplayer and mobile hand tracking runs independently
            this.interactiveObjects.update(time);
            
            const camera = this.sceneManager.getCamera();
            this.multiplayerManager.updatePlayerPosition(
                { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z }
            );
        }

        this.sceneManager.getRenderer().render(this.sceneManager.getScene(), this.sceneManager.getCamera());
    }
}

// Initialize the demo
new VRDemo();