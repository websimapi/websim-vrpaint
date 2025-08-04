import * as THREE from 'three';
import { ButtonHandler } from './buttonHandler.js';
import { GamepadStateManager } from './gamepadStateManager.js';
import { InputEventProcessor } from './inputEventProcessor.js';

export class VRControllerManager {
    constructor(controllers) {
        this.controllers = controllers;
        this.debugRawInput = true;
        this.knownInputSources = new Set(); // Track known input sources
        
        // Initialize sub-modules
        this.buttonHandler = new ButtonHandler();
        this.stateManager = new GamepadStateManager();
        this.eventProcessor = new InputEventProcessor();
    }

    handleNewInputSource(inputSource) {
        const sourceKey = `${inputSource.handedness}_${inputSource.targetRayMode}`;
        if (!this.knownInputSources.has(sourceKey)) {
            this.knownInputSources.add(sourceKey);
            console.log(`Registered new input source: ${inputSource.handedness} (${inputSource.targetRayMode})`);
            
            // Initialize gamepad state for this input source
            if (inputSource.gamepad) {
                this.stateManager.initializeState(inputSource.handedness, Date.now());
            }
        }
    }

    handleRemovedInputSource(inputSource) {
        const sourceKey = `${inputSource.handedness}_${inputSource.targetRayMode}`;
        this.knownInputSources.delete(sourceKey);
        console.log(`Removed input source: ${inputSource.handedness} (${inputSource.targetRayMode})`);
    }

    update(frame, xr) {
        const session = xr.getSession();
        if (!session) {
            console.log('[VRControllerManager] No XR session available');
            return;
        }

        const timestamp = Date.now();
        
        // More robust input source handling
        if (!session.inputSources || session.inputSources.length === 0) {
            // Log less frequently when no input sources are available
            if (timestamp % 2000 < 50) {
                console.log(`[${timestamp}] No input sources available yet, waiting...`);
            }
            return;
        }
        
        // Log all input sources for debugging
        if (this.debugRawInput && timestamp % 1000 < 50) {
            this.logInputSourcesDebug(session.inputSources, timestamp);
        }

        // Update gamepad states with better error handling
        try {
            for (const inputSource of session.inputSources) {
                // Ensure we've registered this input source
                this.handleNewInputSource(inputSource);
                
                if (inputSource.gamepad) {
                    try {
                        this.updateGamepadState(inputSource, timestamp);
                    } catch (error) {
                        console.error(`[${timestamp}] Error updating gamepad for ${inputSource.handedness}:`, error);
                    }
                } else if (inputSource.handedness) {
                    if (timestamp % 2000 < 50) {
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

        // Update controller visuals
        this.controllers.forEach(controller => {
            this.updateControllerVisuals(controller);
        });
    }

    logInputSourcesDebug(inputSources, timestamp) {
        console.log(`[${timestamp}] INPUT SOURCES DEBUG:`, {
            totalSources: inputSources.length,
            sources: Array.from(inputSources).map((source, i) => ({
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

    updateGamepadState(inputSource, timestamp) {
        const gamepad = inputSource.gamepad;
        const handedness = inputSource.handedness;
        
        // Detailed gamepad logging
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
            
            this.updateRawInputDisplay(handedness, gamepad);
        }
        
        // Initialize state if needed
        this.stateManager.initializeState(handedness, timestamp);

        // Update buttons
        this.processButtons(gamepad, handedness, timestamp);

        // Update axes and handle thumbstick
        this.processAxes(gamepad, handedness, timestamp);
    }

    processButtons(gamepad, handedness, timestamp) {
        gamepad.buttons.forEach((button, index) => {
            const buttonState = this.stateManager.updateButtonState(handedness, index, button);
            
            // Log button state changes
            if (buttonState.isPressed !== buttonState.wasPressed || 
                buttonState.isTouched !== buttonState.wasTouched || 
                Math.abs(buttonState.currentValue - buttonState.wasValue) > 0.001) {
                
                console.log(`[${timestamp}] ${handedness.toUpperCase()} BUTTON ${index} CHANGED:`, {
                    buttonName: this.buttonHandler.getButtonName(index),
                    changes: {
                        pressed: { from: buttonState.wasPressed, to: buttonState.isPressed },
                        touched: { from: buttonState.wasTouched, to: buttonState.isTouched },
                        value: { from: buttonState.wasValue.toFixed(4), to: buttonState.currentValue.toFixed(4) }
                    }
                });
            }
            
            // Handle button press/release events
            if (buttonState.isPressed && !buttonState.wasPressed) {
                this.buttonHandler.processButtonPress(handedness, index, button, timestamp, this.eventProcessor);
            } else if (!buttonState.isPressed && buttonState.wasPressed) {
                this.buttonHandler.processButtonRelease(handedness, index, button, timestamp, this.eventProcessor);
            }
        });
    }

    processAxes(gamepad, handedness, timestamp) {
        this.stateManager.updateAxesState(handedness, gamepad.axes, timestamp);
        
        // Remove thumbstick movement dispatching - just log for debugging
        const magnitude = this.stateManager.getThumbstickMagnitude(handedness);
        if (magnitude > 0.05) {
            const axes = this.stateManager.getThumbstickAxes(handedness);
            console.log(`[${timestamp}] ${handedness} thumbstick input: x=${axes.x.toFixed(2)}, y=${axes.y.toFixed(2)}, magnitude=${magnitude.toFixed(2)}`);
        }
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
            
            const currentText = rawInputEl.textContent;
            const otherHand = handedness === 'left' ? 'right' : 'left';
            
            let newText = JSON.stringify(displayData, null, 2);
            if (currentText.includes(otherHand)) {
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

    updateControllerVisuals(controller) {
        // Update controller ray visibility with better VR-optimized colors
        if (controller.line) {
            controller.line.material.opacity = 0.8;
            controller.line.material.color.setHex(0x00ff00); // Bright green for visibility
            // Ensure proper rendering order to prevent artifacts
            controller.line.renderOrder = 1000;
        }
    }

    getGamepadState(handedness) {
        return this.stateManager.getState(handedness);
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