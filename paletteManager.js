import * as THREE from 'three';

export class PaletteManager {
    constructor(scene) {
        this.scene = scene;
        this.selectedColor = 0xff0000; // Default red
        this.brushEnabled = true;
        this.localPaletteObject = null;
        this.lastColorTouch = new Map();
        this.lastToggleTouch = new Map();
    }

    createPaintPalette(clientId, username, isLocalPlayer) {
        // Create artistic palette shape - oval with thumb hole
        const paletteShape = new THREE.Shape();
        
        // Create main oval shape (kidney-shaped palette)
        const width = 0.35;
        const height = 0.25;
        paletteShape.absellipse(0, 0, width/2, height/2, 0, Math.PI * 2, false, 0);
        
        // Create thumb hole
        const thumbHole = new THREE.Path();
        thumbHole.absellipse(-width/3, -height/4, 0.04, 0.03, 0, Math.PI * 2, true);
        paletteShape.holes.push(thumbHole);
        
        // Extrude the shape to give it thickness
        const extrudeSettings = {
            depth: 0.02,
            bevelEnabled: false
        };
        
        const paletteGeometry = new THREE.ExtrudeGeometry(paletteShape, extrudeSettings);
        const paletteMaterial = new THREE.MeshBasicMaterial({ color: 0xf0f0f0 });
        const palette = new THREE.Mesh(paletteGeometry, paletteMaterial);
        
        // Rotate to lay flat
        palette.rotation.x = -Math.PI / 2;
        
        palette.position.set(isLocalPlayer ? 0.2 : 9999, isLocalPlayer ? 1.0 : 9999, isLocalPlayer ? -0.3 : 9999);
        palette.userData = { 
            type: 'palette', 
            grabbable: true,
            size: new THREE.Vector3(width, 0.02, height), // Update size for grabbing
            clientId: clientId
        };
        
        // Add color swatches arranged in artistic palette style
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
            
            // Rotate swatch to lay flat on the palette surface
            swatch.rotation.x = -Math.PI / 2;
            
            // Arrange swatches around the edge of the oval palette in an artistic manner
            const angle = (index / colors.length) * Math.PI * 2;
            const radiusX = width/2.5; // Slightly inside the edge
            const radiusY = height/2.5;
            
            swatch.position.set(
                Math.cos(angle) * radiusX,
                0.011, 
                Math.sin(angle) * radiusY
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

        // Username label for palette
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.width = 256;
        canvas.height = 32;
        context.fillStyle = 'rgba(0,0,0,0.7)';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = 'white';
        context.font = '20px Arial';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(username, canvas.width / 2, canvas.height / 2);
        
        const labelTexture = new THREE.CanvasTexture(canvas);
        const labelMaterial = new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true });
        const labelGeometry = new THREE.PlaneGeometry(0.2, 0.025);
        const label = new THREE.Mesh(labelGeometry, labelMaterial);
        label.position.set(0, 0.012, -0.085); // Position on top edge of palette
        label.rotation.x = -Math.PI / 2;
        palette.add(label);

        this.scene.add(palette);
        
        if (isLocalPlayer) {
            this.localPaletteObject = palette;
        }
        
        console.log(`Paint palette created for ${clientId} with ${colors.length} colors and brush toggle switch`);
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
        
        // Update toggle switch visual on the local palette
        if (this.localPaletteObject) {
            this.localPaletteObject.traverse(item => {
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

    checkFingerTouchColorSelection(handedness, fingerTipPosition, allPalettes) {
        const touchThreshold = 0.02; // Distance threshold for touch detection
        
        allPalettes.forEach(palette => {
            if (!palette) return;

            // Only allow interaction with local palette
            const isLocal = this.localPaletteObject === palette;
            if (!isLocal) return;
            
            // Check if finger tip is near the palette
            const paletteDistance = fingerTipPosition.distanceTo(palette.position);
            if (paletteDistance < 0.3) {
                // Check each color swatch and toggle switch
                palette.children[0].children.forEach(item => {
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
        });
    }

    checkColorSwatchTap(palette, position) {
        if (!palette) return;

        // Only allow interaction with local palette
        const isLocal = this.localPaletteObject === palette;
        if (!isLocal) return;
        
        // Check if tapping near a color swatch or brush toggle
        palette.children[0].children.forEach(item => {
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
        return this.localPaletteObject;
    }
}