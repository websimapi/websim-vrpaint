export class InputEventProcessor {
    constructor() {
        // Event processing utilities
    }

    dispatchDebugInput(detail) {
        document.dispatchEvent(new CustomEvent('debugInput', { detail }));
    }

    dispatchGrabAction(handedness, grabType, intensity, timestamp) {
        console.log(`[${timestamp}] *** GRAB ACTION: ${handedness} ${grabType} with intensity ${intensity.toFixed(4)} ***`);
        
        document.dispatchEvent(new CustomEvent('controllerGrab', {
            detail: { 
                handedness, 
                grabType,
                intensity,
                timestamp
            }
        }));
    }

    dispatchReleaseAction(handedness, grabType, timestamp) {
        console.log(`[${timestamp}] *** RELEASE ACTION: ${handedness} ${grabType} ***`);
        
        document.dispatchEvent(new CustomEvent('controllerRelease', {
            detail: { 
                handedness, 
                grabType,
                timestamp
            }
        }));
    }

    dispatchColorChangeRequest(handedness, timestamp) {
        console.log(`[${timestamp}] *** COLOR CHANGE REQUESTED by ${handedness.toUpperCase()} ***`);
        
        document.dispatchEvent(new CustomEvent('vrColorChange', {
            detail: { handedness, timestamp }
        }));
    }

    dispatchThumbstickMove(handedness, x, y, timestamp) {
        const magnitude = Math.sqrt(x * x + y * y);
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        
        console.log(`[${timestamp}] ${handedness.toUpperCase()} THUMBSTICK:`, {
            x: x.toFixed(4),
            y: y.toFixed(4),
            magnitude: magnitude.toFixed(4),
            angle: angle.toFixed(1) + '°',
            direction: this.getThumbstickDirection(x, y)
        });
        
        this.dispatchDebugInput({
            type: 'thumbstick', 
            handedness, 
            x, y, magnitude, angle,
            timestamp
        });
    }

    getThumbstickDirection(x, y) {
        const angle = Math.atan2(y, x) * 180 / Math.PI;
        if (angle > -45 && angle <= 45) return 'Right';
        if (angle > 45 && angle <= 135) return 'Up';
        if (angle > 135 || angle <= -135) return 'Left';
        if (angle > -135 && angle <= -45) return 'Down';
        return 'Center';
    }
}