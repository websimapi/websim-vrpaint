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
        
        if (!this.gamepadStates.has(handedness)) {
            this.gamepadStates.set(handedness, {
                buttons: [],
                axes: []
            });
        }

        const state = this.gamepadStates.get(handedness);
        
        // Update buttons
        gamepad.buttons.forEach((button, index) => {
            const wasPressed = state.buttons[index]?.pressed || false;
            const isPressed = button.pressed;
            
            if (isPressed && !wasPressed) {
                this.onButtonPress(handedness, index, button);
            } else if (!isPressed && wasPressed) {
                this.onButtonRelease(handedness, index, button);
            }
            
            state.buttons[index] = {
                pressed: isPressed,
                value: button.value
            };
        });

        // Update axes (thumbsticks)
        state.axes = [...gamepad.axes];
        if (state.axes.length >= 2) {
            this.onThumbstickMove(handedness, state.axes[0], state.axes[1]);
        }
    }

    onButtonPress(handedness, buttonIndex, button) {
        console.log(`${handedness} controller button ${buttonIndex} pressed (value: ${button.value})`);
        
        // Dispatch debug event
        document.dispatchEvent(new CustomEvent('debugInput', {
            detail: { 
                type: 'button', 
                handedness, 
                buttonIndex, 
                value: button.value 
            }
        }));
        
        // Handle specific buttons
        switch (buttonIndex) {
            case 0: // Trigger
                console.log(`${handedness} trigger pressed`);
                break;
            case 1: // Grip
                console.log(`${handedness} grip pressed`);
                break;
            case 4: // A/X button
                console.log(`${handedness} A/X button pressed`);
                this.onColorChangeRequest(handedness);
                break;
            case 5: // B/Y button
                console.log(`${handedness} B/Y button pressed`);
                break;
        }
    }

    onButtonRelease(handedness, buttonIndex, button) {
        console.log(`${handedness} controller button ${buttonIndex} released`);
    }

    onThumbstickMove(handedness, x, y) {
        // Only log significant movement
        if (Math.abs(x) > 0.1 || Math.abs(y) > 0.1) {
            console.log(`${handedness} thumbstick: x=${x.toFixed(2)}, y=${y.toFixed(2)}`);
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
}