export class DebugPanel {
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
        
        // Movement state tracking
        this.movementState = {
            velocity: [0, 0, 0],
            handMovement: false,
            thumbstickInput: { left: false, right: false }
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

        // Listen for grab/release events
        document.addEventListener('controllerGrab', (event) => {
            const detail = event.detail;
            this.updateLastInput(`${detail.handedness} ${detail.grabType} grab (${detail.intensity?.toFixed(2)})`);
        });

        document.addEventListener('controllerRelease', (event) => {
            const detail = event.detail;
            this.updateLastInput(`${detail.handedness} ${detail.grabType} release`);
        });

        document.addEventListener('handPinch', (event) => {
            const detail = event.detail;
            this.updateLastInput(`${detail.handedness} hand pinch start (strength: ${detail.strength?.toFixed(2)})`);
        });

        document.addEventListener('handPinchEnd', (event) => {
            const detail = event.detail;
            this.updateLastInput(`${detail.handedness} hand pinch end (${detail.duration}ms)`);
        });
        
        // Listen for movement debug events
        document.addEventListener('debugInput', (event) => {
            const detail = event.detail;
            
            if (detail.type === 'thumbstick') {
                this.movementState.thumbstickInput[detail.handedness] = detail.magnitude > 0.1;
                
                if (detail.magnitude > 0.1) {
                    const movement = detail.handedness === 'left' ? 
                        `Move: ${detail.x.toFixed(2)}, ${detail.y.toFixed(2)}` :
                        `Rotate: ${detail.x.toFixed(2)}, Vertical: ${detail.y.toFixed(2)}`;
                    this.updateLastInput(`${detail.handedness} ${movement}`);
                }
            }
            
            let inputDescription = '';
            switch (detail.type) {
                case 'button':
                    inputDescription = `${detail.handedness} ${detail.buttonName} ${detail.action} (${detail.value?.toFixed(2) || 'N/A'})`;
                    break;
                case 'thumbstick':
                    inputDescription = `${detail.handedness} thumbstick ${detail.magnitude?.toFixed(2)} @ ${detail.angle?.toFixed(0)}°`;
                    break;
                case 'select':
                    inputDescription = `${detail.controllerId} selected ${detail.objectId}`;
                    break;
                case 'hand_grab':
                    inputDescription = `${detail.handedness} hand grabbed ${detail.objectId}`;
                    break;
                default:
                    inputDescription = `${detail.handedness} ${detail.type}`;
            }
            
            this.updateLastInput(`[${detail.timestamp || Date.now()}] ${inputDescription}`);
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