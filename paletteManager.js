import * as THREE from 'three';

export class PaletteManager {
    constructor(scene) {
        this.scene = scene;
        this.selectedColor = 0xff0000; // Default red
        this.brushEnabled = true;
        this.paletteObject = null;
        this.lastColorTouch = new Map();
        this.lastToggleTouch = new Map();
    }

    createPaintPalette() {
        // Create palette base
        const paletteGeometry = new THREE.BoxGeometry(0.3, 0.02, 0.2);
        const paletteMaterial = new THREE.MeshBasicMaterial({ color: 0xf0f0f0 });
        const palette = new THREE.Mesh(paletteGeometry, paletteMaterial);
        palette.position.set(0.2, 1.0, -0.3); // Moved closer to player
        palette.userData = { 
            type: 'palette', 
            grabbable: true,
            size: new THREE.Vector3(0.3, 0.02, 0.2) // Store size for edge grabbing
        };
        
        // Add color swatches
        const colors = [
            0xff0000, // Red
            0x00ff00, // Green  
            0x0000ff, // Blue
            0xffff00, // Yellow
            0xff00ff, // Magenta
            0x00ffff, // Cyan
            0xff8000, // Orange
            0x8000ff, // Purple
            0x000000, // Black
            0xffffff  // White
        ];
        
        const swatchGroup = new THREE.Group();
        colors.forEach((color, index) => {
            const swatchGeometry = new THREE.CircleGeometry(0.025, 8);
            const swatchMaterial = new THREE.MeshBasicMaterial({ color: color });
            const swatch = new THREE.Mesh(swatchGeometry, swatchMaterial);
            
            // Rotate swatch to lay flat on the palette surface (90 degrees around X axis)
            swatch.rotation.x = -Math.PI / 2;
            
            // Arrange in 2 rows of 5
            const row = Math.floor(index / 5);
            const col = index % 5;
            swatch.position.set(
                (col - 2) * 0.055, 
                0.011, 
                (row - 0.5) * 0.055
            );
            swatch.userData = { 
                type: 'colorSwatch', 
                color: color,
                interactable: true 
            };
            
            swatchGroup.add(swatch);
        });
        
        // Add brush toggle switch in the bottom right corner
        const switchBase = new THREE.CircleGeometry(0.02, 16);
        const switchBaseMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
        const switchBaseItem = new THREE.Mesh(switchBase, switchBaseMaterial);
        switchBaseItem.rotation.x = -Math.PI / 2;
        switchBaseItem.position.set(0.12, 0.011, 0.08);
        
        // Toggle indicator (changes color based on state)
        const switchIndicator = new THREE.CircleGeometry(0.015, 16);
        const switchIndicatorMaterial = new THREE.MeshBasicMaterial({ 
            color: this.brushEnabled ? 0x00ff00 : 0xff0000 
        });
        const switchIndicatorItem = new THREE.Mesh(switchIndicator, switchIndicatorMaterial);
        switchIndicatorItem.rotation.x = -Math.PI / 2;
        switchIndicatorItem.position.set(0.12, 0.013, 0.08);
        switchIndicatorItem.userData = { 
            type: 'brushToggle', 
            interactable: true 
        };
        
        swatchGroup.add(switchBaseItem);
        swatchGroup.add(switchIndicatorItem);
        
        palette.add(swatchGroup);
        this.scene.add(palette);
        this.paletteObject = palette;
        
        console.log('Paint palette created with', colors.length, 'colors and brush toggle switch');
        return palette;
    }

    selectColor(color) {
        this.selectedColor = color;
        console.log(`Color selected: #${color.toString(16).padStart(6, '0')}`);
        
        // Dispatch color change event
        document.dispatchEvent(new CustomEvent('colorSelected', {
            detail: { color }
        }));
    }

    toggleBrush() {
        this.brushEnabled = !this.brushEnabled;
        console.log(`Brush ${this.brushEnabled ? 'enabled' : 'disabled'}`);
        
        // Update toggle switch visual
        if (this.paletteObject) {
            this.paletteObject.children[0].children.forEach(item => {
                if (item.userData.type === 'brushToggle') {
                    item.material.color.setHex(this.brushEnabled ? 0x00ff00 : 0xff0000);
                }
            });
        }
        
        // Dispatch brush toggle event
        document.dispatchEvent(new CustomEvent('brushToggled', {
            detail: { enabled: this.brushEnabled }
        }));
    }

    checkFingerTouchColorSelection(handedness, fingerTipPosition) {
        const touchThreshold = 0.02; // Distance threshold for touch detection
        
        if (!this.paletteObject) return;
        
        // Check if finger tip is near the palette
        const paletteDistance = fingerTipPosition.distanceTo(this.paletteObject.position);
        if (paletteDistance < 0.3) {
            // Check each color swatch and toggle switch
            this.paletteObject.children[0].children.forEach(item => {
                if (item.userData.type === 'colorSwatch') {
                    const worldPos = new THREE.Vector3();
                    item.getWorldPosition(worldPos);
                    
                    const swatchDistance = fingerTipPosition.distanceTo(worldPos);
                    if (swatchDistance < touchThreshold) {
                        // Check if this is a new touch (not continuous touching)
                        const touchKey = `${handedness}_${item.userData.color}`;
                        const lastTouchTime = this.lastColorTouch.get(touchKey) || 0;
                        const now = Date.now();
                        
                        // Only trigger color selection if enough time has passed since last touch
                        if (now - lastTouchTime > 300) { // 300ms cooldown
                            console.log(`${handedness} finger touched color swatch: #${item.userData.color.toString(16).padStart(6, '0')}`);
                            this.selectColor(item.userData.color);
                            this.lastColorTouch.set(touchKey, now);
                        }
                    }
                } else if (item.userData.type === 'brushToggle') {
                    const worldPos = new THREE.Vector3();
                    item.getWorldPosition(worldPos);
                    
                    const toggleDistance = fingerTipPosition.distanceTo(worldPos);
                    if (toggleDistance < touchThreshold) {
                        // Check if this is a new touch (not continuous touching)
                        const touchKey = `${handedness}_brushToggle`;
                        const lastTouchTime = this.lastToggleTouch.get(touchKey) || 0;
                        const now = Date.now();
                        
                        // Only trigger toggle if enough time has passed since last touch
                        if (now - lastTouchTime > 300) { // 300ms cooldown
                            this.toggleBrush();
                            this.lastToggleTouch.set(touchKey, now);
                        }
                    }
                }
            });
        }
    }

    checkColorSwatchTap(position) {
        if (!this.paletteObject) return;
        
        // Check if tapping near a color swatch or brush toggle
        this.paletteObject.children[0].children.forEach(item => {
            if (item.userData.type === 'colorSwatch') {
                const worldPos = new THREE.Vector3();
                item.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.03) { // Use a smaller threshold for tapping
                    this.selectColor(item.userData.color);
                }
            } else if (item.userData.type === 'brushToggle') {
                const worldPos = new THREE.Vector3();
                item.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.03) { // Use a smaller threshold for tapping
                    this.toggleBrush();
                }
            }
        });
    }

    getSelectedColor() {
        return this.selectedColor;
    }

    isBrushEnabled() {
        return this.brushEnabled;
    }

    getPaletteObject() {
        return this.paletteObject;
    }
}