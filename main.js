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
            this.sceneManager.getRenderer()
        );
        await this.multiplayerManager.initialize();
        
        // Connect multiplayer to interactive objects and hand tracking
        this.interactiveObjects.setMultiplayerManager(this.multiplayerManager);
        this.handTracking.setMultiplayerManager(this.multiplayerManager);
        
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
        const vrButton = VRButton.createButton(this.sceneManager.getRenderer());
        document.body.appendChild(vrButton);
        
        // Add session event listeners
        this.sceneManager.getRenderer().xr.addEventListener('sessionstart', () => {
            this.debugPanel.updateSessionStatus('VR Session Active');
            this.multiplayerManager.updateVRMode(true);
            console.log('VR Session Started');
        });
        
        this.sceneManager.getRenderer().xr.addEventListener('sessionend', () => {
            this.debugPanel.updateSessionStatus('VR Session Ended');
            this.multiplayerManager.updateVRMode(false);
            console.log('VR Session Ended');
        });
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
                    // Setup VR button for VR-capable users
                    this.setupVR();
                } else {
                    statusEl.textContent = 'WebXR VR not supported. Desktop mode enabled.';
                    statusEl.className = 'not-supported';
                    // Keep desktop-only class, UI remains hidden, but ensure canvas is visible
                    this.ensureCanvasVisible();
                }
            });
        } else {
            statusEl.textContent = 'WebXR not available. Desktop mode enabled.';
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

        if (frame) {
            // Update debug panel
            this.debugPanel.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update controller manager
            this.controllerManager.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update hand tracking (for drawing only)
            this.handTracking.update(frame, this.sceneManager.getRenderer().xr, this.interactiveObjects);
            
            // Update interactive objects (including drawing)
            this.interactiveObjects.update(time);
            
            // Update player position for multiplayer
            const camera = this.sceneManager.getCamera();
            this.multiplayerManager.updatePlayerPosition(
                { x: camera.position.x, y: camera.position.y, z: camera.position.z },
                { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z }
            );
        } else {
            // Desktop mode - still update multiplayer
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