import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { VRControllerManager } from './vrControllerManager.js';
import { InteractiveObjects } from './interactiveObjects.js';
import { HandTracking } from './handTracking.js';
import { DebugPanel } from './debugPanel.js';
import { SceneManager } from './sceneManager.js';
import { MovementController } from './movementController.js';

class VRDemo {
    constructor() {
        this.sceneManager = null;
        this.controllerManager = null;
        this.interactiveObjects = null;
        this.handTracking = null;
        this.debugPanel = null;
        this.movementController = null;
        
        // Debug tracking
        this.lastInputTime = Date.now();
        this.lastFrameTime = 0;
        
        this.init();
    }

    init() {
        // Initialize scene manager
        this.sceneManager = new SceneManager();
        this.sceneManager.setupScene();
        this.sceneManager.setupLighting();
        this.sceneManager.setupEnvironment();
        this.sceneManager.setupControllers((eventType, index, event) => {
            this.handleControllerEvent(eventType, index, event);
        });
        
        this.setupVR();
        this.checkWebXRSupport();
        
        // Initialize other modules
        this.controllerManager = new VRControllerManager(this.sceneManager.getControllers());
        this.interactiveObjects = new InteractiveObjects(this.sceneManager.getScene(), this.controllerManager);
        this.handTracking = new HandTracking();
        this.debugPanel = new DebugPanel();
        this.movementController = new MovementController(this.sceneManager.getRenderer());
        
        // Set up cross-references for collision detection and wall climbing
        this.movementController.setScene(this.sceneManager.getScene());
        this.handTracking.setMovementController(this.movementController);
        
        // Force update collision objects after everything is set up
        setTimeout(() => {
            this.movementController.updateCollisionObjects();
        }, 100);
        
        this.sceneManager.getRenderer().setAnimationLoop((time, frame) => this.render(time, frame));
    }

    handleControllerEvent(eventType, index, event) {
        switch (eventType) {
            case 'selectstart':
                this.interactiveObjects.onSelectStart(index);
                break;
            case 'selectend':
                this.interactiveObjects.onSelectEnd(index);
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
            console.log('VR Session Started');
        });
        
        this.sceneManager.getRenderer().xr.addEventListener('sessionend', () => {
            this.debugPanel.updateSessionStatus('VR Session Ended');
            console.log('VR Session Ended');
        });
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
        // Calculate delta time
        const deltaTime = this.lastFrameTime > 0 ? (time - this.lastFrameTime) / 1000 : 0;
        this.lastFrameTime = time;

        if (frame) {
            // More verbose session debugging
            const session = this.sceneManager.getRenderer().xr.getSession();
            if (session) {
                // Add periodic detailed session logging
                if (time % 5000 < 16) { // Every ~5 seconds
                    console.log(`[${Date.now()}] COMPREHENSIVE SESSION DEBUG:`, {
                        sessionId: session.sessionId,
                        visibilityState: session.visibilityState,
                        frameRate: session.frameRate,
                        renderState: session.renderState,
                        inputSourceCount: session.inputSources.length,
                        detailedInputSources: Array.from(session.inputSources).map((source, i) => {
                            const gamepadDebug = source.gamepad ? {
                                id: source.gamepad.id,
                                connected: source.gamepad.connected,
                                mapping: source.gamepad.mapping,
                                timestamp: source.gamepad.timestamp,
                                buttonStates: source.gamepad.buttons.map((btn, btnIndex) => ({
                                    index: btnIndex,
                                    pressed: btn.pressed,
                                    touched: btn.touched,
                                    value: btn.value,
                                    type: typeof btn,
                                    constructor: btn.constructor.name
                                })),
                                axes: source.gamepad.axes
                            } : null;
                            
                            return {
                                index: i,
                                handedness: source.handedness,
                                targetRayMode: source.targetRayMode,
                                hasGamepad: !!source.gamepad,
                                hasHand: !!source.hand,
                                profiles: source.profiles,
                                gamepadDebug
                            };
                        })
                    });
                }
            }
            
            // Update debug panel
            this.debugPanel.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update controller manager
            this.controllerManager.update(frame, this.sceneManager.getRenderer().xr);
            
            // Update interactive objects
            this.interactiveObjects.update(time);
            
            // Update hand tracking
            this.handTracking.update(frame, this.sceneManager.getRenderer().xr, this.interactiveObjects);
            
            // Update movement controller
            this.movementController.update(deltaTime, this.handTracking);
        }

        this.sceneManager.getRenderer().render(this.sceneManager.getScene(), this.sceneManager.getCamera());
    }
}

// Initialize the demo
new VRDemo();