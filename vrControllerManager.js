import * as THREE from 'three';

export class VRControllerManager {
    constructor(controllers) {
        this.controllers = controllers;
        this.gamepadStates = new Map();
    }

    update(frame, xr) {
        const session = xr.getSession();
        if (!session) return;

        // Update gamepad states
        for (const inputSource of session.inputSources) {
            if (inputSource.gamepad) {
                this.updateGamepadState(inputSource);
            }
        }

        // Update controller positions and interactions
        this.controllers.forEach(controller => {
            this.updateControllerVisuals(controller);
        });
    }

    updateGamepadState(inputSource) {
        const gamepad = inputSource.gamepad;
        const handedness = inputSource.handedness;
        const timestamp = Date.now();
        
        console.log(`[${timestamp}] Raw gamepad data for ${handedness}:`, {
            buttons: gamepad.buttons.map((btn, i) => ({ 
                index: i, 
                pressed: btn.pressed, 
                touched: btn.touched, 
                value: btn.value.toFixed(3) 
            })),
            axes: gamepad.axes.map((axis, i) => ({ 
                index: i, 
                value: axis.toFixed(3) 
            })),
            id: gamepad.id,
            mapping: gamepad.mapping
        });
        
        if (!this.gamepadStates.has(handedness)) {
            this.gamepadStates.set(handedness, {
                buttons: [],
                axes: []
            });
        }

        const state = this.gamepadStates.get(handedness);
        
        // Update buttons with more verbose logging
        gamepad.buttons.forEach((button, index) => {
            const wasPressed = state.buttons[index]?.pressed || false;
            const wasTouched = state.buttons[index]?.touched || false;
            const isPressed = button.pressed;
            const isTouched = button.touched;
            
            // Log any button state changes
            if (isPressed !== wasPressed || isTouched !== wasTouched) {
                console.log(`[${timestamp}] ${handedness} Button ${index} state change:`, {
                    wasPressed,
                    isPressed,
                    wasTouched,
                    isTouched,
                    value: button.value.toFixed(3),
                    buttonObject: button
                });
            }
            
            if (isPressed && !wasPressed) {
                this.onButtonPress(handedness, index, button);
            } else if (!isPressed && wasPressed) {
                this.onButtonRelease(handedness, index, button);
            }
            
            state.buttons[index] = {
                pressed: isPressed,
                touched: isTouched,
                value: button.value
            };
        });

        // Update axes with more verbose logging
        const previousAxes = [...state.axes];
        state.axes = [...gamepad.axes];
        
        // Log significant axis changes
        state.axes.forEach((axis, index) => {
            const prevAxis = previousAxes[index] || 0;
            if (Math.abs(axis - prevAxis) > 0.05) {
                console.log(`[${timestamp}] ${handedness} Axis ${index} changed:`, {
                    from: prevAxis.toFixed(3),
                    to: axis.toFixed(3),
                    delta: (axis - prevAxis).toFixed(3)
                });
            }
        });
        
        if (state.axes.length >= 2) {
            this.onThumbstickMove(handedness, state.axes[0], state.axes[1]);
        }
    }

    onButtonPress(handedness, buttonIndex, button) {
        const timestamp = Date.now();
        const buttonName = this.getButtonName(buttonIndex);
        
        console.log(`[${timestamp}] BUTTON PRESS DETECTED:`, {
            handedness,
            buttonIndex,
            buttonName,
            value: button.value.toFixed(3),
            pressed: button.pressed,
            touched: button.touched
        });
        
        // Dispatch debug event
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'button', 
                handedness, 
                buttonIndex,
                buttonName,
                value: button.value,
                timestamp
            }
        }));
        
        // Handle specific buttons with verbose logging
        switch (buttonIndex) {
            case 0: // Trigger
                console.log(`[${timestamp}] ${handedness} TRIGGER PRESSED - Value: ${button.value.toFixed(3)}`);
                break;
            case 1: // Grip
                console.log(`[${timestamp}] ${handedness} GRIP PRESSED - Value: ${button.value.toFixed(3)}`);
                break;
            case 2: // Touchpad/Thumbstick press
                console.log(`[${timestamp}] ${handedness} THUMBSTICK PRESS - Value: ${button.value.toFixed(3)}`);
                break;
            case 3: // Menu button
                console.log(`[${timestamp}] ${handedness} MENU BUTTON PRESSED - Value: ${button.value.toFixed(3)}`);
                break;
            case 4: // A/X button
                console.log(`[${timestamp}] ${handedness} A/X BUTTON PRESSED - Value: ${button.value.toFixed(3)}`);
                this.onColorChangeRequest(handedness);
                break;
            case 5: // B/Y button
                console.log(`[${timestamp}] ${handedness} B/Y BUTTON PRESSED - Value: ${button.value.toFixed(3)}`);
                break;
            default:
                console.log(`[${timestamp}] ${handedness} UNKNOWN BUTTON ${buttonIndex} PRESSED - Value: ${button.value.toFixed(3)}`);
        }
    }

    onButtonRelease(handedness, buttonIndex, button) {
        const timestamp = Date.now();
        const buttonName = this.getButtonName(buttonIndex);
        
        console.log(`[${timestamp}] BUTTON RELEASE DETECTED:`, {
            handedness,
            buttonIndex,
            buttonName,
            value: button.value.toFixed(3)
        });
    }

    onThumbstickMove(handedness, x, y) {
        // More verbose thumbstick logging
        const magnitude = Math.sqrt(x * x + y * y);
        if (magnitude > 0.1) {
            const timestamp = Date.now();
            console.log(`[${timestamp}] ${handedness} THUMBSTICK MOVE:`, {
                x: x.toFixed(3),
                y: y.toFixed(3),
                magnitude: magnitude.toFixed(3),
                angle: (Math.atan2(y, x) * 180 / Math.PI).toFixed(1) + '°'
            });
        }
    }

    onColorChangeRequest(handedness) {
        // Dispatch custom event for color change
        document.dispatchEvent(new CustomEvent('vrColorChange', {
            detail: { handedness }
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