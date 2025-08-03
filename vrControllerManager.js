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
        
        // More detailed gamepad logging
        if (this.debugRawInput) {
            console.log(`[${timestamp}] DETAILED GAMEPAD STATE for ${handedness}:`, {
                id: gamepad.id,
                mapping: gamepad.mapping,
                connected: gamepad.connected,
                timestamp: gamepad.timestamp,
                buttonCount: gamepad.buttons.length,
                axisCount: gamepad.axes.length,
                buttons: gamepad.buttons.map((btn, i) => ({ 
                    index: i, 
                    pressed: btn.pressed, 
                    touched: btn.touched, 
                    value: parseFloat(btn.value.toFixed(4))
                })),
                axes: gamepad.axes.map((axis, i) => ({ 
                    index: i, 
                    value: parseFloat(axis.toFixed(4))
                }))
            });
            
            // Update raw input display
            this.updateRawInputDisplay(handedness, gamepad);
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

        // Update axes with detailed logging
        const previousAxes = [...state.axes];
        state.axes = [...gamepad.axes];
        
        // Log significant axis changes
        state.axes.forEach((axis, index) => {
            const prevAxis = previousAxes[index] || 0;
            if (Math.abs(axis - prevAxis) > 0.01) { // Lower threshold for more sensitivity
                console.log(`[${timestamp}] ${handedness} AXIS ${index} MOVED:`, {
                    from: prevAxis.toFixed(4),
                    to: axis.toFixed(4),
                    delta: (axis - prevAxis).toFixed(4),
                    magnitude: Math.abs(axis).toFixed(4)
                });
            }
        });
        
        // Handle thumbstick input
        if (state.axes.length >= 2) {
            const magnitude = Math.sqrt(state.axes[0] * state.axes[0] + state.axes[1] * state.axes[1]);
            if (magnitude > 0.05) { // Lower threshold
                this.onThumbstickMove(handedness, state.axes[0], state.axes[1], timestamp);
            }
        }
        
        state.lastUpdate = timestamp;
    }

    updateRawInputDisplay(handedness, gamepad) {
        const rawInputEl = document.getElementById('raw-input-data');
        if (rawInputEl) {
            const displayData = {
                [handedness]: {
                    id: gamepad.id,
                    buttons: gamepad.buttons.map((btn, i) => 
                        `${i}:${btn.pressed?'P':'_'}${btn.touched?'T':'_'}(${btn.value.toFixed(2)})`
                    ).join(' '),
                    axes: gamepad.axes.map((axis, i) => `${i}:${axis.toFixed(2)}`).join(' ')
                }
            };
            
            // Preserve other hand's data
            const currentText = rawInputEl.textContent;
            const otherHand = handedness === 'left' ? 'right' : 'left';
            
            let newText = JSON.stringify(displayData, null, 2);
            if (currentText.includes(otherHand)) {
                // Try to preserve other hand data (simple approach)
                newText = `${handedness}: ${JSON.stringify(displayData[handedness])}\n`;
                if (currentText.includes(otherHand)) {
                    const lines = currentText.split('\n');
                    const otherHandLine = lines.find(line => line.includes(otherHand));
                    if (otherHandLine) {
                        newText += otherHandLine;
                    }
                }
            }
            
            rawInputEl.textContent = newText;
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
        
        // Handle specific buttons with improved grab/release logic
        switch (buttonIndex) {
            case 0: // Trigger - Primary grab
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} TRIGGER GRAB *** - Value: ${button.value.toFixed(4)}`);
                this.onGrabAction(handedness, 'trigger', button.value, timestamp);
                break;
            case 1: // Grip - Secondary grab
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} GRIP GRAB *** - Value: ${button.value.toFixed(4)}`);
                this.onGrabAction(handedness, 'grip', button.value, timestamp);
                break;
            case 2: // Thumbstick press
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
        
        // Handle release actions for grab buttons
        if (buttonIndex === 0 || buttonIndex === 1) {
            const grabType = buttonIndex === 0 ? 'trigger' : 'grip';
            this.onReleaseAction(handedness, grabType, timestamp);
        }
        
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

    onGrabAction(handedness, grabType, intensity, timestamp) {
        console.log(`[${timestamp}] *** GRAB ACTION: ${handedness} ${grabType} with intensity ${intensity.toFixed(4)} ***`);
        
        // Dispatch grab event
        document.dispatchEvent(new CustomEvent('controllerGrab', {
            detail: { 
                handedness, 
                grabType,
                intensity,
                timestamp
            }
        }));
    }

    onReleaseAction(handedness, grabType, timestamp) {
        console.log(`[${timestamp}] *** RELEASE ACTION: ${handedness} ${grabType} ***`);
        
        // Dispatch release event
        document.dispatchEvent(new CustomEvent('controllerRelease', {
            detail: { 
                handedness, 
                grabType,
                timestamp
            }
        }));
    }

    onThumbstickMove(handedness, x, y, timestamp) {
        const magnitude = Math.sqrt(x * x + y * y);
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        
        console.log(`[${timestamp}] ${handedness.toUpperCase()} THUMBSTICK:`, {
            x: x.toFixed(4),
            y: y.toFixed(4),
            magnitude: magnitude.toFixed(4),
            angle: angle.toFixed(1) + '°',
            direction: this.getThumbstickDirection(x, y)
        });
        
        // Dispatch debug event
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'thumbstick', 
                handedness, 
                x, y, magnitude, angle,
                timestamp
            }
        }));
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