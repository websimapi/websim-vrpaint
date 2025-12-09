import * as THREE from 'three';
// import { VRButton } from 'three/addons/webxr/VRButton.js'; // Using custom implementation for better error handling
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
        
        // Initialize multiplayer manager
        this.multiplayerManager = new MultiplayerManager(
            this.sceneManager.getScene(),
            this.sceneManager.getCamera(),
            this.sceneManager.getRenderer(),
            this.interactiveObjects
        );
        
        // Check for WebXR support immediately to ensure UI loads
        this.checkWebXRSupport();
        
        // Make hand tracker globally accessible for drawing
        window.handTracker = this.handTracking;
        
        // Start rendering loop immediately
        this.sceneManager.getRenderer().setAnimationLoop((time, frame) => this.render(time, frame));

        // Initialize multiplayer in background
        await this.multiplayerManager.initialize();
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
        if (this.vrButtonCreated) return;

        const renderer = this.sceneManager.getRenderer();
        
        // Custom VR Button Implementation to handle errors and state better
        const button = document.createElement('button');
        button.id = 'VRButton';
        button.textContent = 'ENTER VR';
        // Styling is handled by CSS (#VRButton), but we ensure it's not hidden
        button.style.display = 'block'; 
        
        let currentSession = null;
        // Store removed elements to restore them later
        const removedUiElements = [];

        const onSessionStarted = (session) => {
            session.addEventListener('end', onSessionEnded);
            renderer.xr.setSession(session);
            button.textContent = 'EXIT VR';
            currentSession = session;
            
            // Remove UI elements completely from DOM to prevent artifacts
            // This fixes the "black semi-transparent boxes" glitch by removing the source elements entirely
            const uiIds = ['info', 'controls-info', 'debug-panel'];
            uiIds.forEach(id => {
                const el = document.getElementById(id);
                if (el && el.parentNode) {
                    removedUiElements.push({
                        element: el,
                        parent: el.parentNode,
                        nextSibling: el.nextSibling
                    });
                    el.parentNode.removeChild(el);
                }
            });

            // Also remove the VR button from DOM
            if (button.parentNode) {
                removedUiElements.push({
                    element: button,
                    parent: button.parentNode,
                    nextSibling: button.nextSibling
                });
                button.parentNode.removeChild(button);
            }
            
            // Session state updates
            this.isVRSessionActive = true;
            this.sessionInitialized = false;
            this.inputSourcesReady = false;
            this.initializationRetries = 0;
            
            this.debugPanel.updateSessionStatus('VR Session Starting...');
            this.multiplayerManager.updateVRMode(true);
            console.log('VR Session Started - UI elements removed from DOM');
            
            // Initialize input monitoring immediately
            this.setupInputHandling(session);
        };

        const onSessionEnded = () => {
            if (currentSession) {
                currentSession.removeEventListener('end', onSessionEnded);
                currentSession = null;
            }
            
            // Restore UI elements to DOM
            while (removedUiElements.length > 0) {
                const item = removedUiElements.pop();
                if (item.parent) {
                    item.parent.insertBefore(item.element, item.nextSibling);
                }
            }

            button.textContent = 'ENTER VR';
            // Ensure button is visible
            button.style.display = 'block';
            
            // Session state updates
            this.isVRSessionActive = false;
            this.sessionInitialized = false;
            this.inputSourcesReady = false;
            this.debugPanel.updateSessionStatus('VR Session Ended');
            this.multiplayerManager.updateVRMode(false);
            console.log('VR Session Ended - UI elements restored');
        };

        button.onclick = async () => {
            if (currentSession === null) {
                // Request new session - removed 'layers' to prevent distortion artifacts
                const sessionInit = { 
                    optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] 
                };
                
                try {
                    const session = await navigator.xr.requestSession('immersive-vr', sessionInit);
                    onSessionStarted(session);
                } catch (error) {
                    console.error('Failed to create XR session:', error);
                    this.debugPanel.updateSessionStatus(`VR Error: ${error.message}`);
                    
                    if (error.name === 'InvalidStateError' || error.message.includes('active')) {
                        alert('A VR session is already running. Please check your headset menu to resume or exit.');
                    } else {
                        alert('Could not start VR session: ' + error.message);
                    }
                }
            } else {
                // End existing session
                if (currentSession) {
                    currentSession.end();
                }
            }
        };

        document.body.appendChild(button);
        this.vrButtonCreated = true;
    }

    setupInputHandling(session) {
        const checkInputs = () => {
            if (session.inputSources && session.inputSources.length > 0) {
                if (!this.inputSourcesReady) {
                    this.inputSourcesReady = true;
                    this.sessionInitialized = true;
                    this.debugPanel.updateSessionStatus('VR Session Active - Inputs Ready');
                    console.log(`Input sources detected: ${session.inputSources.length}`);
                }
            }
        };

        // Check immediately
        checkInputs();

        // Listen for changes (controllers/hands connecting later)
        session.addEventListener('inputsourceschange', (event) => {
            console.log('Input sources changed:', event);
            checkInputs();
        });
        
        // Backup polling for the first few seconds
        let retries = 0;
        const maxRetries = 20;
        const pollInterval = setInterval(() => {
            checkInputs();
            retries++;
            if (this.inputSourcesReady || retries >= maxRetries || !this.isVRSessionActive) {
                clearInterval(pollInterval);
                if (!this.inputSourcesReady && this.isVRSessionActive) {
                    console.log('Input source polling finished without sources. Waiting for events.');
                    this.debugPanel.updateSessionStatus('VR Active - Waiting for controllers...');
                    // We still mark session as initialized so rendering works
                    this.sessionInitialized = true; 
                }
            }
        }, 250);
    }

    checkWebXRSupport() {
        const statusEl = document.getElementById('status');
        
        // Always setup desktop controls.
        this.multiplayerManager.setupDesktopControls();

        if ('xr' in navigator) {
            navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
                if (supported) {
                    this.enableVRMode(statusEl);
                } else {
                    this.enableDesktopMode(statusEl, 'WebXR VR not supported. Desktop mode enabled.');
                }
            }).catch((error) => {
                console.warn('Error checking WebXR support:', error);
                // Attempt to show VR button anyway if there was an error checking
                this.enableVRMode(statusEl);
            });
        } else {
            this.enableDesktopMode(statusEl, 'WebXR not available. Desktop mode enabled.');
        }
    }

    enableVRMode(statusEl) {
        if (statusEl) {
            statusEl.textContent = 'WebXR VR supported';
            statusEl.className = 'supported';
        }
        // VR is supported, remove desktop-only class to show UI
        document.body.classList.remove('desktop-only');
        // Setup VR button for VR-capable users (with proper session management)
        this.setupVR();
    }

    enableDesktopMode(statusEl, message) {
        if (statusEl) {
            statusEl.textContent = message;
            statusEl.className = 'not-supported';
        }
        // Keep desktop-only class, UI remains hidden, but ensure canvas is visible
        this.ensureCanvasVisible();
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
                
                // Update hand tracking (for drawing only)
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