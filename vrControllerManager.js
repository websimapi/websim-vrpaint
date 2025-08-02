import * as THREE from 'three';

export class VRControllerManager {
    constructor(controllers) {
        this.controllers = controllers;
        this.gamepadStates = new Map();
        this.debugRawInput = true; // Enable detailed debugging
    }

    update(frame, xr) {
        const session = xr.getSession();
        if (!session) {
            console.log('[VRControllerManager] No XR session available');
            return;
        }

        const timestamp = Date.now();
        
        // Log all input sources for debugging
        if (this.debugRawInput && timestamp % 1000 < 50) { // Every ~1 second
            console.log(`[${timestamp}] INPUT SOURCES DEBUG:`, {
                totalSources: session.inputSources.length,
                sources: Array.from(session.inputSources).map((source, i) => ({
                    index: i,
                    handedness: source.handedness,
                    targetRayMode: source.targetRayMode,
                    hasGamepad: !!source.gamepad,
                    hasHand: !!source.hand,
                    gamepadAvailable: source.gamepad ? 'YES' : 'NO',
                    gamepadId: source.gamepad?.id || 'N/A',
                    gamepadMapping: source.gamepad?.mapping || 'N/A',
                    buttonCount: source.gamepad?.buttons?.length || 0,
                    axisCount: source.gamepad?.axes?.length || 0
                }))
            });
        }

        // Update gamepad states with better error handling
        try {
            for (const inputSource of session.inputSources) {
                if (inputSource.gamepad) {
                    try {
                        this.updateGamepadState(inputSource, timestamp);
                    } catch (error) {
                        console.error(`[${timestamp}] Error updating gamepad for ${inputSource.handedness}:`, error);
                    }
                } else if (inputSource.handedness) {
                    // Log when we have a controller but no gamepad
                    if (timestamp % 2000 < 50) { // Every ~2 seconds
                        console.log(`[${timestamp}] ${inputSource.handedness} controller has no gamepad:`, {
                            targetRayMode: inputSource.targetRayMode,
                            profiles: inputSource.profiles
                        });
                    }
                }
            }
        } catch (error) {
            console.error(`[${timestamp}] Error in controller update:`, error);
        }

        // Update controller positions and interactions
        this.controllers.forEach(controller => {
            this.updateControllerVisuals(controller);
        });
    }

    updateGamepadState(inputSource, timestamp) {
        const gamepad = inputSource.gamepad;
        const handedness = inputSource.handedness;
        
        // More detailed gamepad logging with movement-specific data
        if (this.debugRawInput) {
            const movementData = this.calculateMovementData(gamepad.axes);
            console.log(`[${timestamp}] COMPREHENSIVE GAMEPAD STATE for ${handedness}:`, {
                id: gamepad.id,
                mapping: gamepad.mapping,
                connected: gamepad.connected,
                timestamp: gamepad.timestamp,
                buttonCount: gamepad.buttons.length,
                axisCount: gamepad.axes.length,
                buttons: gamepad.buttons.map((btn, i) => ({ 
                    index: i, 
                    name: this.getButtonName(i),
                    pressed: btn.pressed, 
                    touched: btn.touched, 
                    value: parseFloat(btn.value.toFixed(4))
                })),
                axes: gamepad.axes.map((axis, i) => ({ 
                    index: i, 
                    name: this.getAxisName(i),
                    value: parseFloat(axis.toFixed(4))
                })),
                movementAnalysis: movementData,
                rawGamepadObject: {
                    buttonsRaw: Array.from(gamepad.buttons).map(b => ({pressed: b.pressed, touched: b.touched, value: b.value})),
                    axesRaw: Array.from(gamepad.axes)
                }
            });
            
            // Enhanced raw input display with movement data
            this.updateRawInputDisplay(handedness, gamepad, movementData);
            
            // Log to global debug array for copying
            this.logToGlobalDebug(handedness, gamepad, movementData, timestamp);
        }
        
        if (!this.gamepadStates.has(handedness)) {
            this.gamepadStates.set(handedness, {
                buttons: [],
                axes: [],
                lastUpdate: timestamp
            });
            console.log(`[${timestamp}] Initialized gamepad state for ${handedness}`);
        }

        const state = this.gamepadStates.get(handedness);
        
        // Add detailed button state debugging
        console.log(`[${timestamp}] BUTTON STATE ANALYSIS for ${handedness}:`, {
            currentStateLength: state.buttons.length,
            gamepadButtonCount: gamepad.buttons.length,
            stateExists: !!state,
            lastUpdate: state.lastUpdate
        });
        
        // Update buttons with comprehensive logging
        gamepad.buttons.forEach((button, index) => {
            const wasPressed = state.buttons[index]?.pressed || false;
            const wasTouched = state.buttons[index]?.touched || false;
            const wasValue = state.buttons[index]?.value || 0;
            
            const isPressed = button.pressed;
            const isTouched = button.touched;
            const currentValue = button.value;
            
            // Log EVERY button state for debugging
            console.log(`[${timestamp}] BUTTON ${index} DETAILED STATE for ${handedness}:`, {
                buttonName: this.getButtonName(index),
                rawButton: {
                    pressed: button.pressed,
                    touched: button.touched, 
                    value: button.value,
                    constructor: button.constructor.name
                },
                previousState: {
                    pressed: wasPressed,
                    touched: wasTouched,
                    value: wasValue
                },
                currentState: {
                    pressed: isPressed,
                    touched: isTouched,
                    value: currentValue
                },
                changeDetected: {
                    pressedChanged: isPressed !== wasPressed,
                    touchedChanged: isTouched !== wasTouched,
                    valueChanged: Math.abs(currentValue - wasValue) > 0.001
                },
                willTriggerPress: isPressed && !wasPressed,
                willTriggerRelease: !isPressed && wasPressed
            });
            
            // Log ANY change in button state
            if (isPressed !== wasPressed || isTouched !== wasTouched || Math.abs(currentValue - wasValue) > 0.001) {
                console.log(`[${timestamp}] ${handedness.toUpperCase()} BUTTON ${index} CHANGED:`, {
                    buttonName: this.getButtonName(index),
                    changes: {
                        pressed: { from: wasPressed, to: isPressed },
                        touched: { from: wasTouched, to: isTouched },
                        value: { from: wasValue.toFixed(4), to: currentValue.toFixed(4) }
                    },
                    rawButton: {
                        pressed: button.pressed,
                        touched: button.touched,
                        value: button.value
                    }
                });
            }
            
            // Handle button press events
            if (isPressed && !wasPressed) {
                console.log(`[${timestamp}] *** TRIGGERING BUTTON PRESS for ${handedness} button ${index} ***`);
                this.onButtonPress(handedness, index, button, timestamp);
            } else if (!isPressed && wasPressed) {
                console.log(`[${timestamp}] *** TRIGGERING BUTTON RELEASE for ${handedness} button ${index} ***`);
                this.onButtonRelease(handedness, index, button, timestamp);
            }
            
            // Handle touch events
            if (isTouched && !wasTouched) {
                console.log(`[${timestamp}] ${handedness} Button ${index} TOUCH START`);
            } else if (!isTouched && wasTouched) {
                console.log(`[${timestamp}] ${handedness} Button ${index} TOUCH END`);
            }
            
            state.buttons[index] = {
                pressed: isPressed,
                touched: isTouched,
                value: currentValue
            };
        });

        // Enhanced axis change detection and logging
        const previousAxes = [...state.axes];
        state.axes = [...gamepad.axes];
        
        // Log ALL axis changes with movement implications
        state.axes.forEach((axis, index) => {
            const prevAxis = previousAxes[index] || 0;
            if (Math.abs(axis - prevAxis) > 0.001) { // Even more sensitive
                const axisName = this.getAxisName(index);
                const movementImplication = this.getMovementImplication(index, axis, handedness);
                
                console.log(`[${timestamp}] ${handedness.toUpperCase()} AXIS ${index} (${axisName}) CHANGED:`, {
                    from: prevAxis.toFixed(4),
                    to: axis.toFixed(4),
                    delta: (axis - prevAxis).toFixed(4),
                    magnitude: Math.abs(axis).toFixed(4),
                    movementImplication,
                    deadzone: Math.abs(axis) > 0.1 ? 'ACTIVE' : 'IN_DEADZONE'
                });
                
                // Log to debug panel immediately
                document.dispatchEvent(new CustomEvent('debugInput', {
                    detail: { 
                        type: 'axis', 
                        handedness, 
                        axisIndex: index,
                        axisName: axisName,
                        value: axis,
                        previousValue: prevAxis,
                        movementImplication,
                        timestamp
                    }
                }));
            }
        });
        
        // Enhanced thumbstick movement detection
        if (state.axes.length >= 2) {
            const x = state.axes[0];
            const y = state.axes[1];
            const magnitude = Math.sqrt(x * x + y * y);
            const prevX = previousAxes[0] || 0;
            const prevY = previousAxes[1] || 0;
            const prevMagnitude = Math.sqrt(prevX * prevX + prevY * prevY);
            
            // Log movement even for small changes
            if (magnitude > 0.01 || Math.abs(magnitude - prevMagnitude) > 0.01) {
                const movementVector = this.calculateMovementVector(x, y);
                console.log(`[${timestamp}] ${handedness.toUpperCase()} MOVEMENT INPUT:`, {
                    axes: { x: x.toFixed(4), y: y.toFixed(4) },
                    previousAxes: { x: prevX.toFixed(4), y: prevY.toFixed(4) },
                    magnitude: magnitude.toFixed(4),
                    previousMagnitude: prevMagnitude.toFixed(4),
                    angle: (Math.atan2(y, x) * 180 / Math.PI).toFixed(1) + '°',
                    direction: this.getThumbstickDirection(x, y),
                    movementVector,
                    playerMovementData: {
                        forward: movementVector.forward,
                        right: movementVector.right,
                        speed: movementVector.magnitude,
                        canMove: magnitude > 0.1 ? 'YES' : 'NO (below deadzone)'
                    }
                });
                
                this.onThumbstickMove(handedness, x, y, timestamp, movementVector);
            }
        }
        
        state.lastUpdate = timestamp;
    }

    calculateMovementData(axes) {
        if (axes.length < 2) return { available: false };
        
        const x = axes[0];
        const y = axes[1];
        const magnitude = Math.sqrt(x * x + y * y);
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        const direction = this.getThumbstickDirection(x, y);
        const movementVector = this.calculateMovementVector(x, y);
        
        return {
            available: true,
            primaryStick: { x, y, magnitude, angle, direction },
            secondaryStick: axes.length >= 4 ? {
                x: axes[2],
                y: axes[3],
                magnitude: Math.sqrt(axes[2] * axes[2] + axes[3] * axes[3])
            } : null,
            movementVector,
            deadzoneStatus: magnitude > 0.1 ? 'ACTIVE' : 'IN_DEADZONE',
            allAxes: axes.map((axis, i) => ({ index: i, value: axis, name: this.getAxisName(i) }))
        };
    }

    calculateMovementVector(x, y) {
        const magnitude = Math.sqrt(x * x + y * y);
        return {
            forward: -y, // Invert Y for forward movement
            right: x,
            magnitude: magnitude,
            normalized: magnitude > 0 ? { forward: -y / magnitude, right: x / magnitude } : { forward: 0, right: 0 }
        };
    }

    getMovementImplication(axisIndex, value, handedness) {
        const axisMap = {
            0: `${handedness === 'left' ? 'PLAYER STRAFE' : 'CAMERA TURN'} ${value > 0 ? 'RIGHT' : 'LEFT'}`,
            1: `${handedness === 'left' ? 'PLAYER MOVE' : 'CAMERA TURN'} ${value > 0 ? 'BACKWARD' : 'FORWARD'}`,
            2: `${handedness === 'left' ? 'UNKNOWN' : 'CAMERA LOOK'} ${value > 0 ? 'RIGHT' : 'LEFT'}`,
            3: `${handedness === 'left' ? 'UNKNOWN' : 'CAMERA LOOK'} ${value > 0 ? 'DOWN' : 'UP'}`
        };
        
        const implication = axisMap[axisIndex] || `UNKNOWN AXIS ${axisIndex}`;
        const strength = Math.abs(value) > 0.1 ? 'ACTIVE' : 'DEADZONE';
        return `${implication} (${strength})`;
    }

    getAxisName(axisIndex) {
        const axisNames = {
            0: 'Left Stick X / Right Stick X',
            1: 'Left Stick Y / Right Stick Y', 
            2: 'Right Stick X / Trigger',
            3: 'Right Stick Y / Trigger'
        };
        return axisNames[axisIndex] || `Axis ${axisIndex}`;
    }

    logToGlobalDebug(handedness, gamepad, movementData, timestamp) {
        if (!window.debugLog) window.debugLog = [];
        
        const debugEntry = `[${timestamp}] ${handedness.toUpperCase()} INPUT: ` +
            `Buttons=[${gamepad.buttons.map((b, i) => b.pressed ? `B${i}` : '').filter(x => x).join(',')}] ` +
            `Axes=[${gamepad.axes.map((a, i) => `${i}:${a.toFixed(3)}`).join(',')}] ` +
            `Movement=${movementData.available ? `Forward:${movementData.movementVector.forward.toFixed(3)} Right:${movementData.movementVector.right.toFixed(3)} Mag:${movementData.movementVector.magnitude.toFixed(3)}` : 'N/A'}`;
        
        window.debugLog.push(debugEntry);
        
        // Keep last 200 entries for more comprehensive data
        if (window.debugLog.length > 200) {
            window.debugLog = window.debugLog.slice(-200);
        }
    }

    updateRawInputDisplay(handedness, gamepad, movementData) {
        const rawInputEl = document.getElementById('raw-input-data');
        if (rawInputEl) {
            const displayData = {
                [handedness]: {
                    id: gamepad.id,
                    buttons: gamepad.buttons.map((btn, i) => 
                        `${i}:${btn.pressed?'P':'_'}${btn.touched?'T':'_'}(${btn.value.toFixed(2)})`
                    ).join(' '),
                    axes: gamepad.axes.map((axis, i) => `${i}:${axis.toFixed(3)}`).join(' '),
                    movement: movementData.available ? {
                        vector: `F:${movementData.movementVector.forward.toFixed(3)} R:${movementData.movementVector.right.toFixed(3)}`,
                        magnitude: movementData.movementVector.magnitude.toFixed(3),
                        direction: movementData.primaryStick.direction,
                        deadzone: movementData.deadzoneStatus
                    } : 'N/A'
                }
            };
            
            // Update display with enhanced data
            let displayText = JSON.stringify(displayData, null, 1);
            rawInputEl.textContent = displayText;
        }
    }

    onButtonPress(handedness, buttonIndex, button, timestamp) {
        const buttonName = this.getButtonName(buttonIndex);
        
        console.log(`[${timestamp}] *** BUTTON PRESS CONFIRMED ***`, {
            handedness: handedness.toUpperCase(),
            buttonIndex,
            buttonName,
            value: button.value.toFixed(4),
            pressed: button.pressed,
            touched: button.touched,
            buttonObject: button,
            buttonType: typeof button,
            buttonKeys: Object.keys(button)
        });
        
        // Force update debug panel immediately
        this.updateDebugPanelImmediate(handedness, buttonIndex, buttonName, 'press', timestamp);
        
        // Dispatch debug event with more data
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'button', 
                handedness, 
                buttonIndex,
                buttonName,
                value: button.value,
                timestamp,
                action: 'press'
            }
        }));
        
        // Handle specific buttons with more detailed logging
        switch (buttonIndex) {
            case 0: // Trigger
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} TRIGGER ACTIVATED *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 1: // Grip
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} GRIP ACTIVATED *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 2: // Touchpad/Thumbstick press
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} THUMBSTICK PRESS *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 3: // Menu button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} MENU BUTTON *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 4: // A/X button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} A/X BUTTON *** - Value: ${button.value.toFixed(4)}`);
                this.onColorChangeRequest(handedness, timestamp);
                break;
            case 5: // B/Y button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} B/Y BUTTON *** - Value: ${button.value.toFixed(4)}`);
                break;
            default:
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} UNKNOWN BUTTON ${buttonIndex} *** - Value: ${button.value.toFixed(4)}`);
        }
    }

    updateDebugPanelImmediate(handedness, buttonIndex, buttonName, action, timestamp) {
        // Directly update debug panel for immediate feedback
        const inputDescription = `${handedness} ${buttonName} ${action}`;
        const debugEvent = new CustomEvent('debugInput', {
            detail: { 
                type: 'button', 
                handedness, 
                buttonIndex,
                buttonName,
                timestamp,
                action,
                immediate: true
            }
        });
        
        // Force immediate dispatch
        setTimeout(() => {
            document.dispatchEvent(debugEvent);
        }, 0);
        
        console.log(`[${timestamp}] IMMEDIATE DEBUG UPDATE: ${inputDescription}`);
    }

    onButtonRelease(handedness, buttonIndex, button, timestamp) {
        const buttonName = this.getButtonName(buttonIndex);
        
        console.log(`[${timestamp}] BUTTON RELEASE:`, {
            handedness: handedness.toUpperCase(),
            buttonIndex,
            buttonName,
            value: button.value.toFixed(4)
        });
        
        // Dispatch debug event
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'button', 
                handedness, 
                buttonIndex,
                buttonName,
                value: button.value,
                timestamp,
                action: 'release'
            }
        }));
    }

    onThumbstickMove(handedness, x, y, timestamp, movementVector) {
        const magnitude = Math.sqrt(x * x + y * y);
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        
        console.log(`[${timestamp}] ${handedness.toUpperCase()} THUMBSTICK MOVEMENT:`, {
            raw: { x: x.toFixed(4), y: y.toFixed(4) },
            magnitude: magnitude.toFixed(4),
            angle: angle.toFixed(1) + '°',
            direction: this.getThumbstickDirection(x, y),
            movementVector: {
                forward: movementVector.forward.toFixed(4),
                right: movementVector.right.toFixed(4),
                magnitude: movementVector.magnitude.toFixed(4)
            },
            playerMovement: {
                canMove: magnitude > 0.1,
                speed: (magnitude * 100).toFixed(1) + '%',
                forwardIntensity: Math.abs(movementVector.forward).toFixed(3),
                strafeIntensity: Math.abs(movementVector.right).toFixed(3),
                dominantDirection: Math.abs(movementVector.forward) > Math.abs(movementVector.right) ? 'FORWARD/BACK' : 'STRAFE'
            }
        });
        
        // Enhanced debug event with movement data
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'thumbstick', 
                handedness, 
                x, y, magnitude, angle,
                movementVector,
                playerMovementReady: magnitude > 0.1,
                timestamp
            }
        }));
        
        // Trigger player movement event for immediate response
        if (handedness === 'left' && magnitude > 0.1) {
            document.dispatchEvent(new CustomEvent('playerMovement', {
                detail: {
                    handedness,
                    movementVector,
                    magnitude,
                    timestamp
                }
            }));
        }
    }

    getThumbstickDirection(x, y) {
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        if (angle > -45 && angle <= 45) return 'Right';
        if (angle > 45 && angle <= 135) return 'Up';
        if (angle > 135 || angle <= -135) return 'Left';
        if (angle > -135 && angle <= -45) return 'Down';
        return 'Center';
    }

    onColorChangeRequest(handedness, timestamp) {
        console.log(`[${timestamp}] *** COLOR CHANGE REQUESTED by ${handedness.toUpperCase()} ***`);
        
        // Dispatch custom event for color change
        document.dispatchEvent(new CustomEvent('vrColorChange', {
            detail: { handedness, timestamp }
        }));
    }

    updateControllerVisuals(controller) {
        // Update controller ray visibility and color based on interaction state
        if (controller.line) {
            controller.line.material.opacity = 0.7;
            controller.line.material.color.setHex(0x00ffff);
        }
    }

    getGamepadState(handedness) {
        return this.gamepadStates.get(handedness);
    }

    getButtonName(buttonIndex) {
        const buttonNames = {
            0: 'Trigger',
            1: 'Grip',
            2: 'Thumbstick Press',
            3: 'Menu',
            4: 'A/X Button',
            5: 'B/Y Button'
        };
        return buttonNames[buttonIndex] || `Unknown Button ${buttonIndex}`;
    }
}