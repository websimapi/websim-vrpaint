export class GamepadStateManager {
    constructor() {
        this.gamepadStates = new Map();
    }

    initializeState(handedness, timestamp) {
        if (!this.gamepadStates.has(handedness)) {
            this.gamepadStates.set(handedness, {
                buttons: [],
                axes: [],
                lastUpdate: timestamp
            });
            console.log(`[${timestamp}] Initialized gamepad state for ${handedness}`);
        }
    }

    getState(handedness) {
        return this.gamepadStates.get(handedness);
    }

    updateButtonState(handedness, buttonIndex, button) {
        const state = this.gamepadStates.get(handedness);
        if (!state) return { wasPressed: false, wasTouched: false, wasValue: 0 };

        const wasPressed = state.buttons[buttonIndex]?.pressed || false;
        const wasTouched = state.buttons[buttonIndex]?.touched || false;
        const wasValue = state.buttons[buttonIndex]?.value || 0;
        
        const isPressed = button.pressed;
        const isTouched = button.touched;
        const currentValue = button.value;

        // Update state
        state.buttons[buttonIndex] = {
            pressed: isPressed,
            touched: isTouched,
            value: currentValue
        };

        return { wasPressed, wasTouched, wasValue, isPressed, isTouched, currentValue };
    }

    updateAxesState(handedness, gamepadAxes, timestamp) {
        const state = this.gamepadStates.get(handedness);
        if (!state) return [];

        const previousAxes = [...state.axes];
        state.axes = [...gamepadAxes];
        
        // Log significant axis changes
        state.axes.forEach((axis, index) => {
            const prevAxis = previousAxes[index] || 0;
            if (Math.abs(axis - prevAxis) > 0.01) {
                console.log(`[${timestamp}] ${handedness} AXIS ${index} MOVED:`, {
                    from: prevAxis.toFixed(4),
                    to: axis.toFixed(4),
                    delta: (axis - prevAxis).toFixed(4),
                    magnitude: Math.abs(axis).toFixed(4)
                });
            }
        });

        state.lastUpdate = timestamp;
        return previousAxes;
    }

    getThumbstickMagnitude(handedness) {
        const state = this.gamepadStates.get(handedness);
        if (!state || state.axes.length < 2) return 0;
        
        return Math.sqrt(state.axes[0] * state.axes[0] + state.axes[1] * state.axes[1]);
    }

    getThumbstickAxes(handedness) {
        const state = this.gamepadStates.get(handedness);
        if (!state || state.axes.length < 2) return { x: 0, y: 0 };
        
        return { x: state.axes[0], y: state.axes[1] };
    }
}