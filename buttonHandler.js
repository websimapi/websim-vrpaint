export class ButtonHandler {
    constructor() {
        this.buttonNames = {
            0: 'Trigger',
            1: 'Grip',
            2: 'Thumbstick Press',
            3: 'Menu',
            4: 'A/X Button',
            5: 'B/Y Button'
        };
    }

    getButtonName(buttonIndex) {
        return this.buttonNames[buttonIndex] || `Unknown Button ${buttonIndex}`;
    }

    processButtonPress(handedness, buttonIndex, button, timestamp, eventProcessor) {
        const buttonName = this.getButtonName(buttonIndex);
        
        console.log(`[${timestamp}] *** BUTTON PRESS CONFIRMED ***`, {
            handedness: handedness.toUpperCase(),
            buttonIndex,
            buttonName,
            value: button.value.toFixed(4),
            pressed: button.pressed,
            touched: button.touched
        });
        
        // Dispatch debug event
        eventProcessor.dispatchDebugInput({
            type: 'button', 
            handedness, 
            buttonIndex,
            buttonName,
            value: button.value,
            timestamp,
            action: 'press'
        });
        
        // Handle specific button actions
        this.handleSpecificButtonPress(handedness, buttonIndex, button, timestamp, eventProcessor);
    }

    processButtonRelease(handedness, buttonIndex, button, timestamp, eventProcessor) {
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
            eventProcessor.dispatchReleaseAction(handedness, grabType, timestamp);
        }
        
        // Dispatch debug event
        eventProcessor.dispatchDebugInput({
            type: 'button', 
            handedness, 
            buttonIndex,
            buttonName,
            value: button.value,
            timestamp,
            action: 'release'
        });
    }

    handleSpecificButtonPress(handedness, buttonIndex, button, timestamp, eventProcessor) {
        switch (buttonIndex) {
            case 0: // Trigger - Primary grab
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} TRIGGER GRAB *** - Value: ${button.value.toFixed(4)}`);
                eventProcessor.dispatchGrabAction(handedness, 'trigger', button.value, timestamp);
                break;
            case 1: // Grip - Secondary grab
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} GRIP GRAB *** - Value: ${button.value.toFixed(4)}`);
                eventProcessor.dispatchGrabAction(handedness, 'grip', button.value, timestamp);
                break;
            case 2: // Thumbstick press
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} THUMBSTICK PRESS *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 3: // Menu button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} MENU BUTTON *** - Value: ${button.value.toFixed(4)}`);
                break;
            case 4: // A/X button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} A/X BUTTON *** - Value: ${button.value.toFixed(4)}`);
                eventProcessor.dispatchColorChangeRequest(handedness, timestamp);
                break;
            case 5: // B/Y button
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} B/Y BUTTON *** - Value: ${button.value.toFixed(4)}`);
                break;
            default:
                console.log(`[${timestamp}] *** ${handedness.toUpperCase()} UNKNOWN BUTTON ${buttonIndex} *** - Value: ${button.value.toFixed(4)}`);
        }
    }
}