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
        
        // Movement system
        this.moveSpeed = 3.0; // units per second
        this.rotationSpeed = 1.5; // radians per second
        this.playerGroup = new THREE.Group();
        
        // Debug tracking
        this.debugPanel = new DebugPanel();
        this.lastInputTime = Date.now();
        
        this.init();
    }

    init() {
        this.setupScene();
        this.setupLighting();
        this.setupControllers();
        this.setupEnvironment();
        this.setupVR();
        this.checkWebXRSupport();
        this.setupMovementSystem();
        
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

        // Add camera to player group for movement
        this.playerGroup.add(this.camera);
        this.scene.add(this.playerGroup);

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
        const timestamp = () => Date.now();
        
        controller.addEventListener('selectstart', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SELECT START EVENT:`, {
                controllerId: index,
                event: event,
                controller: controller,
                position: controller.position,
                quaternion: controller.quaternion
            });
            this.interactiveObjects.onSelectStart(index);
        });

        controller.addEventListener('selectend', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SELECT END EVENT:`, {
                controllerId: index,
                event: event
            });
            this.interactiveObjects.onSelectEnd(index);
        });

        controller.addEventListener('squeezestart', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SQUEEZE START EVENT:`, {
                controllerId: index,
                event: event
            });
        });

        controller.addEventListener('squeezeend', (event) => {
            console.log(`[${timestamp()}] CONTROLLER ${index} SQUEEZE END EVENT:`, {
                controllerId: index,
                event: event
            });
        });

        // Add more event listeners for debugging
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
        
        // Add session event listeners
        this.renderer.xr.addEventListener('sessionstart', () => {
            this.debugPanel.updateSessionStatus('VR Session Active');
            console.log('VR Session Started');
        });
        
        this.renderer.xr.addEventListener('sessionend', () => {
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

    setupMovementSystem() {
        // Listen for movement events
        document.addEventListener('vrMovement', (event) => {
            this.handleMovementInput(event.detail);
        });
        
        // Set initial player position
        this.playerGroup.position.set(0, 0, 3);
        this.playerRotation = 0; // Track rotation separately
        
        console.log('Movement system initialized');
    }

    handleMovementInput(detail) {
        const { handedness, x, y, magnitude } = detail;
        
        // Only process significant input
        if (magnitude < 0.1) return;
        
        const timestamp = Date.now();
        
        if (handedness === 'left') {
            // Left stick controls movement
            console.log(`[${timestamp}] Left stick movement: x=${x.toFixed(2)}, y=${y.toFixed(2)}`);
            
            // Forward/backward movement (y-axis)
            // Side movement (x-axis)
            this.pendingMovement = { x, y: -y }; // Invert Y for forward/back
            
        } else if (handedness === 'right') {
            // Right stick controls rotation (only x-axis for left/right turning)
            console.log(`[${timestamp}] Right stick rotation: x=${x.toFixed(2)}`);
            
            this.pendingRotation = x;
        }
    }

    updateMovement(deltaTime) {
        const movementState = this.controllerManager.getMovementState();
        
        // Handle left stick movement
        const leftStick = movementState.leftStick;
        if (Math.abs(leftStick.x) > 0.1 || Math.abs(leftStick.y) > 0.1) {
            // Calculate movement in world space
            const moveVector = new THREE.Vector3();
            
            // Forward/backward movement (relative to current rotation)
            const forwardAmount = -leftStick.y * this.moveSpeed * deltaTime;
            const sideAmount = leftStick.x * this.moveSpeed * deltaTime;
            
            // Apply rotation to movement vector
            moveVector.x = Math.sin(this.playerRotation) * forwardAmount + Math.cos(this.playerRotation) * sideAmount;
            moveVector.z = Math.cos(this.playerRotation) * forwardAmount - Math.sin(this.playerRotation) * sideAmount;
            
            this.playerGroup.position.add(moveVector);
            
            console.log(`Movement: forward=${forwardAmount.toFixed(2)}, side=${sideAmount.toFixed(2)}, pos=(${this.playerGroup.position.x.toFixed(2)}, ${this.playerGroup.position.z.toFixed(2)})`);
        }
        
        // Handle right stick rotation
        const rightStick = movementState.rightStick;
        if (Math.abs(rightStick.x) > 0.1) {
            const rotationAmount = rightStick.x * this.rotationSpeed * deltaTime;
            this.playerRotation += rotationAmount;
            
            // Apply rotation to player group
            this.playerGroup.rotation.y = this.playerRotation;
            
            console.log(`Rotation: ${(this.playerRotation * 180 / Math.PI).toFixed(1)}°`);
        }
    }

    render(time, frame) {
        const deltaTime = this.lastTime ? (time - this.lastTime) / 1000 : 0;
        this.lastTime = time;
        
        if (frame) {
            // More verbose session debugging
            const session = this.renderer.xr.getSession();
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
            this.debugPanel.update(frame, this.renderer.xr);
            
            // Update controller manager
            this.controllerManager.update(frame, this.renderer.xr);
            
            // Update interactive objects
            this.interactiveObjects.update(time);
            
            // Update hand tracking
            this.handTracking.update(frame, this.renderer.xr, this.interactiveObjects);
            
            // Update movement system
            this.updateMovement(deltaTime);
        }

        this.renderer.render(this.scene, this.camera);
    }
}

// Debug Panel Class
class DebugPanel {
    constructor() {
        this.sessionStatusEl = document.getElementById('session-status');
        this.leftControllerEl = document.getElementById('left-controller');
        this.rightControllerEl = document.getElementById('right-controller');
        this.leftHandEl = document.getElementById('left-hand');
        this.rightHandEl = document.getElementById('right-hand');
        this.lastInputEl = document.getElementById('last-input');
        this.rawInputDataEl = document.getElementById('raw-input-data');
        
        this.controllerStates = {
            left: { connected: false, buttons: [], lastSeen: 0 },
            right: { connected: false, buttons: [], lastSeen: 0 }
        };
        
        this.handStates = {
            left: { detected: false, pinching: false },
            right: { detected: false, pinching: false }
        };
        
        this.setupEventListeners();
        
        // Add periodic logging for debugging
        setInterval(() => {
            this.logPeriodicStatus();
        }, 3000);
    }
    
    setupEventListeners() {
        // Listen for VR events with more detailed logging
        document.addEventListener('vrColorChange', (event) => {
            const timestamp = Date.now();
            console.log(`[${timestamp}] VR Color Change Event:`, event.detail);
            this.updateLastInput(`Color change: ${event.detail.handedness} at ${timestamp}`);
        });
        
        // Listen for debug input events
        document.addEventListener('debugInput', (event) => {
            const detail = event.detail;
            const timestamp = detail.timestamp || Date.now();
            
            let inputDescription = '';
            switch (detail.type) {
                case 'button':
                    inputDescription = `${detail.handedness} ${detail.buttonName} ${detail.action} (${detail.value?.toFixed(2) || 'N/A'})`;
                    break;
                case 'thumbstick':
                    inputDescription = `${detail.handedness} thumbstick ${detail.magnitude?.toFixed(2)} @ ${detail.angle?.toFixed(0)}°`;
                    break;
                default:
                    inputDescription = `${detail.handedness} ${detail.type}`;
            }
            
            this.updateLastInput(`[${timestamp}] ${inputDescription}`);
        });
    }
    
    logPeriodicStatus() {
        const timestamp = Date.now();
        console.log(`[${timestamp}] PERIODIC STATUS CHECK:`, {
            leftController: {
                connected: this.controllerStates.left.connected,
                lastSeen: this.controllerStates.left.lastSeen,
                timeSinceLastSeen: timestamp - this.controllerStates.left.lastSeen
            },
            rightController: {
                connected: this.controllerStates.right.connected,
                lastSeen: this.controllerStates.right.lastSeen,  
                timeSinceLastSeen: timestamp - this.controllerStates.right.lastSeen
            }
        });
    }
    
    update(frame, xr) {
        const session = xr.getSession();
        if (!session) return;
        
        const timestamp = Date.now();
        
        // Reset states
        this.controllerStates.left.connected = false;
        this.controllerStates.right.connected = false;
        this.handStates.left.detected = false;
        this.handStates.right.detected = false;
        
        // Update controller states with better error handling
        try {
            for (const inputSource of session.inputSources) {
                const handedness = inputSource.handedness;
                
                if (inputSource.gamepad) {
                    this.updateControllerState(handedness, inputSource.gamepad, timestamp);
                }
                
                if (inputSource.hand) {
                    this.updateHandState(handedness, inputSource.hand, frame, xr);
                }
            }
        } catch (error) {
            console.error(`[${timestamp}] Error in debug panel update:`, error);
        }
        
        this.updateDisplay();
    }
    
    updateControllerState(handedness, gamepad, timestamp) {
        const state = this.controllerStates[handedness];
        state.connected = true;
        state.lastSeen = timestamp;
        
        // Check buttons with better error handling
        try {
            state.buttons = gamepad.buttons.map((button, index) => ({
                index,
                pressed: button.pressed,
                touched: button.touched,
                value: button.value
            }));
        } catch (error) {
            console.error(`[${timestamp}] Error reading buttons for ${handedness}:`, error);
            state.buttons = [];
        }
    }
    
    updateHandState(handedness, hand, frame, xr) {
        const state = this.handStates[handedness];
        state.detected = true;
        
        // Check for pinch
        const indexTip = hand.get('index-finger-tip');
        const thumbTip = hand.get('thumb-tip');
        
        if (indexTip && thumbTip) {
            const refSpace = xr.getReferenceSpace();
            const indexPose = frame.getJointPose(indexTip, refSpace);
            const thumbPose = frame.getJointPose(thumbTip, refSpace);
            
            if (indexPose && thumbPose) {
                const indexPos = indexPose.transform.position;
                const thumbPos = thumbPose.transform.position;
                
                const dx = indexPos.x - thumbPos.x;
                const dy = indexPos.y - thumbPos.y;
                const dz = indexPos.z - thumbPos.z;
                const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                
                const wasPinching = state.pinching;
                state.pinching = distance < 0.03;
                
                if (state.pinching && !wasPinching) {
                    this.updateLastInput(`${handedness} hand pinch detected`);
                }
            }
        }
    }
    
    updateDisplay() {
        // Update controller displays
        this.updateControllerDisplay('left', this.leftControllerEl);
        this.updateControllerDisplay('right', this.rightControllerEl);
        
        // Update hand displays
        this.updateHandDisplay('left', this.leftHandEl);
        this.updateHandDisplay('right', this.rightHandEl);
    }
    
    updateControllerDisplay(handedness, element) {
        const state = this.controllerStates[handedness];
        
        if (state.connected) {
            const pressedButtons = state.buttons.filter(b => b.pressed);
            const buttonText = pressedButtons.length > 0 ? 
                ` (${pressedButtons.map(b => `B${b.index}`).join(', ')})` : '';
            
            element.textContent = `${handedness}: Connected${buttonText}`;
            element.className = pressedButtons.length > 0 ? 'button-pressed' : 'status-active';
        } else {
            element.textContent = `${handedness}: Disconnected`;
            element.className = 'status-inactive';
        }
        
        // Reset connection state for next frame
        this.controllerStates[handedness].connected = false;
    }
    
    updateHandDisplay(handedness, element) {
        const state = this.handStates[handedness];
        
        if (state.detected) {
            const pinchText = state.pinching ? ' (Pinching)' : '';
            element.textContent = `${handedness} Hand: Detected${pinchText}`;
            element.className = state.pinching ? 'button-pressed' : 'status-active';
        } else {
            element.textContent = `${handedness} Hand: Not detected`;
            element.className = 'status-inactive';
        }
        
        // Reset detection state for next frame
        this.handStates[handedness].detected = false;
    }
    
    updateSessionStatus(status) {
        this.sessionStatusEl.textContent = status;
        this.sessionStatusEl.className = status.includes('Active') ? 'status-active' : 'status-inactive';
    }
    
    updateLastInput(input) {
        const timestamp = Date.now();
        let timestampedInput;
        
        // Check if input already has timestamp
        if (input.includes('[')) {
            timestampedInput = input;
        } else {
            timestampedInput = `[${timestamp}] ${input}`;
        }
        
        this.lastInputEl.textContent = timestampedInput;
        this.lastInputEl.className = 'button-pressed';
        
        // Clear the highlight after a short delay
        setTimeout(() => {
            this.lastInputEl.className = '';
        }, 1000);
        
        console.log('DEBUG PANEL INPUT: ' + timestampedInput);
        
        // Also log to a debug array for easy copying
        if (!window.debugLog) window.debugLog = [];
        window.debugLog.push(timestampedInput);
        
        // Keep only last 100 entries for more data
        if (window.debugLog.length > 100) {
            window.debugLog = window.debugLog.slice(-100);
        }
    }
}

// Initialize the demo
new VRDemo();