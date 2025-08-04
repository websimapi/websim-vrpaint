import * as THREE from 'three';

export class PaletteManager {
    constructor(scene) {
        this.scene = scene;
        this.selectedColor = 0xff0000; // Default red
        this.brushEnabled = true;
        this.brushSize = 0.01; // Default brush size
        this.minBrushSize = 0.005;
        this.maxBrushSize = 0.03;
        this.localPaletteObject = null;
        this.lastColorTouch = new Map();
        this.lastToggleTouch = new Map();
        this.lastSliderTouch = new Map();
        this.sliderDragStart = new Map();
        this.sliderPinchActive = new Map(); // Track active slider pinch per hand
        this.setupSliderEventListeners();
    }

    setupSliderEventListeners() {
        // Listen for pinch start events to detect slider interaction
        document.addEventListener('handPinch', (event) => {
            this.handleSliderPinchStart(event.detail.handedness, event.detail.position);
        });

        // Listen for pinch end events to stop slider interaction
        document.addEventListener('handPinchEnd', (event) => {
            this.handleSliderPinchEnd(event.detail.handedness);
        });
    }

    handleSliderPinchStart(handedness, pinchPosition) {
        if (!this.localPaletteObject) return;

        // Check if pinch is near the slider area - more precise detection
        const sliderHandle = this.findSliderHandle();
        const sliderTrack = this.findSliderTrack();
        
        if (sliderHandle && sliderTrack) {
            const handleWorldPos = new THREE.Vector3();
            sliderHandle.getWorldPosition(handleWorldPos);
            
            const trackWorldPos = new THREE.Vector3();
            sliderTrack.getWorldPosition(trackWorldPos);
            
            // More precise detection areas that match actual geometry
            const distanceToHandle = pinchPosition.distanceTo(handleWorldPos);
            const distanceToTrack = pinchPosition.distanceTo(trackWorldPos);
            
            if (distanceToHandle < 0.06 || distanceToTrack < 0.04) { // Much smaller, more precise detection
                console.log(`${handedness} started pinching slider`);
                this.sliderPinchActive.set(handedness, {
                    active: true,
                    startPosition: pinchPosition.clone(),
                    startSliderPosition: this.getBrushSizeSliderPosition()
                });
                
                // Dispatch event to prevent palette grabbing
                document.dispatchEvent(new CustomEvent('sliderInteractionStart', {
                    detail: { handedness, position: pinchPosition }
                }));
            }
        }
    }

    handleSliderPinchEnd(handedness) {
        if (this.sliderPinchActive.has(handedness)) {
            console.log(`${handedness} stopped pinching slider`);
            this.sliderPinchActive.delete(handedness);
            
            // Dispatch event to allow palette grabbing again
            document.dispatchEvent(new CustomEvent('sliderInteractionEnd', {
                detail: { handedness }
            }));
        }
    }

    findSliderHandle() {
        if (!this.localPaletteObject) return null;
        let handle = null;
        this.localPaletteObject.traverse(child => {
            if (child.userData.type === 'sliderHandle') {
                handle = child;
            }
        });
        return handle;
    }

    findSliderTrack() {
        if (!this.localPaletteObject) return null;
        let track = null;
        this.localPaletteObject.traverse(child => {
            if (child.userData.type === 'sliderTrack') {
                track = child;
            }
        });
        return track;
    }

    createPaintPalette(clientId, username, isLocalPlayer) {
        // Create palette base
        const paletteGeometry = new THREE.BoxGeometry(0.3, 0.02, 0.25); // Made slightly taller for slider
        const paletteMaterial = new THREE.MeshBasicMaterial({ color: 0xf0f0f0 });
        const palette = new THREE.Mesh(paletteGeometry, paletteMaterial);
        palette.position.set(isLocalPlayer ? 0.2 : 9999, isLocalPlayer ? 1.0 : 9999, isLocalPlayer ? -0.3 : 9999);
        palette.userData = { 
            type: 'palette', 
            grabbable: true,
            size: new THREE.Vector3(0.3, 0.02, 0.25), // Updated size
            clientId: clientId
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

        // Add brush size slider at the bottom
        this.createBrushSizeSlider(swatchGroup);
        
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
        label.position.set(0, 0.012, -0.11); // Moved slightly down for new palette size
        label.rotation.x = -Math.PI / 2;
        palette.add(label);

        this.scene.add(palette);
        
        if (isLocalPlayer) {
            this.localPaletteObject = palette;
        }
        
        console.log(`Paint palette created for ${clientId} with ${colors.length} colors, brush toggle switch, and brush size slider`);
        return palette;
    }

    createBrushSizeSlider(parentGroup) {
        // Slider base track - made wider and more visible
        const sliderTrackGeometry = new THREE.BoxGeometry(0.24, 0.008, 0.015); // Wider and taller
        const sliderTrackMaterial = new THREE.MeshBasicMaterial({ color: 0x444444 });
        const sliderTrack = new THREE.Mesh(sliderTrackGeometry, sliderTrackMaterial);
        sliderTrack.position.set(0, 0.015, 0.1);
        sliderTrack.userData = { 
            type: 'sliderTrack', 
            interactable: true,
            isSlider: true
        };
        parentGroup.add(sliderTrack);

        // Slider handle - reduced height to not stick out as much
        const sliderHandleGeometry = new THREE.ConeGeometry(0.02, 0.025, 8); // Smaller and less prominent
        const sliderHandleMaterial = new THREE.MeshBasicMaterial({ color: 0x4ecdc4 });
        const sliderHandle = new THREE.Mesh(sliderHandleGeometry, sliderHandleMaterial);
        sliderHandle.rotation.x = -Math.PI / 2;
        sliderHandle.rotation.z = Math.PI / 2;
        
        // Position handle based on current brush size - much closer to palette surface
        const sliderPosition = this.getBrushSizeSliderPosition();
        sliderHandle.position.set(sliderPosition, 0.02, 0.1); // Much lower height
        sliderHandle.userData = { 
            type: 'sliderHandle', 
            interactable: true,
            isDraggable: true,
            isSlider: true
        };
        parentGroup.add(sliderHandle);

        // Smaller, more precise collision area around slider
        const sliderCollisionGeometry = new THREE.BoxGeometry(0.26, 0.025, 0.02); // Much smaller collision area
        const sliderCollisionMaterial = new THREE.MeshBasicMaterial({ 
            color: 0xff0000, 
            transparent: true, 
            opacity: 0.0 // Invisible but still detectable
        });
        const sliderCollision = new THREE.Mesh(sliderCollisionGeometry, sliderCollisionMaterial);
        sliderCollision.position.set(0, 0.018, 0.1); // Closer to actual slider
        sliderCollision.userData = { 
            type: 'sliderCollision', 
            interactable: true,
            isSlider: true
        };
        parentGroup.add(sliderCollision);

        // Add size indicators (small and large triangles at ends)
        const smallIndicatorGeometry = new THREE.ConeGeometry(0.004, 0.012, 4);
        const smallIndicator = new THREE.Mesh(smallIndicatorGeometry, new THREE.MeshBasicMaterial({ color: 0x999999 }));
        smallIndicator.rotation.x = -Math.PI / 2;
        smallIndicator.rotation.z = Math.PI / 2;
        smallIndicator.position.set(-0.1, 0.02, 0.1);
        parentGroup.add(smallIndicator);

        const largeIndicatorGeometry = new THREE.ConeGeometry(0.012, 0.02, 4);
        const largeIndicator = new THREE.Mesh(largeIndicatorGeometry, new THREE.MeshBasicMaterial({ color: 0x999999 }));
        largeIndicator.rotation.x = -Math.PI / 2;
        largeIndicator.rotation.z = Math.PI / 2;
        largeIndicator.position.set(0.1, 0.02, 0.1);
        parentGroup.add(largeIndicator);
    }

    getBrushSizeSliderPosition() {
        // Convert brush size to slider position (-0.1 to 0.1 range for wider track)
        const normalizedSize = (this.brushSize - this.minBrushSize) / (this.maxBrushSize - this.minBrushSize);
        return -0.1 + (normalizedSize * 0.2);
    }

    setBrushSizeFromSliderPosition(position) {
        // Convert slider position to brush size
        const clampedPosition = Math.max(-0.1, Math.min(0.1, position)); // Adjusted range for wider track
        const normalizedPosition = (clampedPosition + 0.1) / 0.2;
        this.brushSize = this.minBrushSize + (normalizedPosition * (this.maxBrushSize - this.minBrushSize));
        
        // Update slider handle position
        if (this.localPaletteObject) {
            this.localPaletteObject.traverse(item => {
                if (item.userData.type === 'sliderHandle') {
                    item.position.x = clampedPosition;
                    item.position.y = 0.02; // Keep it at reduced height
                    // Scale the handle to show brush size
                    const sizeScale = 1.0 + (normalizedPosition * 0.3); // Reduced scaling
                    item.scale.set(sizeScale, sizeScale, sizeScale);
                }
            });
        }

        console.log(`Brush size set to: ${this.brushSize.toFixed(4)}`);
        
        // Dispatch brush size change event
        document.dispatchEvent(new CustomEvent('brushSizeChanged', {
            detail: { size: this.brushSize }
        }));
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
        const touchThreshold = 0.025; // Slightly increased for better detection
        
        // First check if we're actively pinching the slider
        const sliderPinch = this.sliderPinchActive.get(handedness);
        if (sliderPinch && sliderPinch.active) {
            this.updateSliderFromPinch(handedness, fingerTipPosition, sliderPinch);
            return; // Don't process other interactions while pinching slider
        }
        
        allPalettes.forEach(palette => {
            if (!palette) return;

            // Only allow interaction with local palette
            const isLocal = this.localPaletteObject === palette;
            if (!isLocal) return;
            
            // Check if finger tip is near the palette
            const paletteDistance = fingerTipPosition.distanceTo(palette.position);
            if (paletteDistance < 0.4) { // Increased detection range
                // Check each interactive element
                palette.children[0].children.forEach(item => {
                    // Skip slider interactions here as they're handled separately
                    if (item.userData.isSlider) return;
                    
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

    updateSliderFromPinch(handedness, currentPinchPosition, sliderPinch) {
        // Calculate the change in X position since pinch started
        const deltaX = currentPinchPosition.x - sliderPinch.startPosition.x;
        
        // Scale the movement to be more responsive but not too sensitive
        const scaledDelta = deltaX * 1.5;
        
        // Calculate new slider position
        const newSliderPosition = sliderPinch.startSliderPosition + scaledDelta;
        
        // Update brush size from the new position
        this.setBrushSizeFromSliderPosition(newSliderPosition);
        
        console.log(`Slider pinch update: deltaX=${deltaX.toFixed(3)}, newPos=${newSliderPosition.toFixed(3)}, brushSize=${this.brushSize.toFixed(4)}`);
    }

    isSliderActive(handedness) {
        return this.sliderPinchActive.has(handedness) && this.sliderPinchActive.get(handedness).active;
    }

    handleSliderInteraction(handedness, fingerTipPosition, sliderItem) {
        // This method is now deprecated in favor of pinch-based interaction
        // Keeping it for backward compatibility but it won't be called during pinch
        return;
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

    getBrushSize() {
        return this.brushSize;
    }

    getPaletteObject() {
        return this.localPaletteObject;
    }
}