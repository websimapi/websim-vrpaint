import * as THREE from 'three';

export class PaletteManager {
    constructor(scene) {
        this.scene = scene;
        this.selectedColor = 0xff0000; // Default red
        this.brushEnabled = true;
        this.localPaletteObject = null;
        this.lastColorTouch = new Map();
        this.lastToggleTouch = new Map();
        this.colorSphere = null;
        this.colorSphereVisible = false;
        this.lastMultiColorTouch = 0;
    }

    createPaintPalette(clientId, username, isLocalPlayer) {
        // Create artistic palette shape with thumb hole
        const paletteShape = new THREE.Shape();
        
        // Main palette oval
        const paletteWidth = 0.35;
        const paletteHeight = 0.25;
        paletteShape.absellipse(0, 0, paletteWidth, paletteHeight, 0, Math.PI * 2, false, 0);
        
        // Create thumb hole
        const thumbHole = new THREE.Path();
        thumbHole.absellipse(paletteWidth * 0.7, 0, 0.04, 0.06, 0, Math.PI * 2, false, 0);
        paletteShape.holes.push(thumbHole);
        
        const paletteGeometry = new THREE.ExtrudeGeometry(paletteShape, {
            depth: 0.015,
            bevelEnabled: true,
            bevelThickness: 0.003,
            bevelSize: 0.005,
            bevelSegments: 8
        });
        
        const paletteMaterial = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
        const palette = new THREE.Mesh(paletteGeometry, paletteMaterial);
        
        // Rotate to lay flat
        palette.rotation.x = -Math.PI / 2;
        palette.position.set(isLocalPlayer ? 0.2 : 9999, isLocalPlayer ? 1.0 : 9999, isLocalPlayer ? -0.3 : 9999);
        palette.userData = { 
            type: 'palette', 
            grabbable: true,
            size: new THREE.Vector3(paletteWidth * 2, 0.02, paletteHeight * 2),
            clientId: clientId
        };
        
        // Add color swatches around the perimeter
        const colors = [
            0xff0000, // Red
            0xff8000, // Orange  
            0xffff00, // Yellow
            0x80ff00, // Yellow-green
            0x00ff00, // Green
            0x00ff80, // Green-cyan
            0x00ffff, // Cyan
            0x0080ff, // Light blue
            0x0000ff, // Blue
            0x8000ff, // Purple
            0xff00ff, // Magenta
            0xff0080, // Pink
            0x000000, // Black
            0xffffff  // White
        ];
        
        const swatchGroup = new THREE.Group();
        colors.forEach((color, index) => {
            const swatchGeometry = new THREE.CircleGeometry(0.02, 8);
            const swatchMaterial = new THREE.MeshBasicMaterial({ color: color });
            const swatch = new THREE.Mesh(swatchGeometry, swatchMaterial);
            
            // Arrange in oval around the perimeter
            const angle = (index / colors.length) * Math.PI * 2;
            const radiusX = paletteWidth * 0.85;
            const radiusY = paletteHeight * 0.85;
            
            swatch.rotation.x = -Math.PI / 2;
            swatch.position.set(
                Math.cos(angle) * radiusX,
                0.008,
                Math.sin(angle) * radiusY
            );
            swatch.userData = { 
                type: 'colorSwatch', 
                color: color,
                interactable: true,
                swatchIndex: index
            };
            
            swatchGroup.add(swatch);
        });
        
        // Add multi-color button in center
        const multiColorGeometry = new THREE.CylinderGeometry(0.035, 0.035, 0.01, 16);
        
        // Create rainbow gradient material for multi-color button
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const ctx = canvas.getContext('2d');
        
        // Create radial rainbow gradient
        const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
        gradient.addColorStop(0, '#ffffff');
        gradient.addColorStop(0.2, '#ff0000');
        gradient.addColorStop(0.35, '#ffff00');
        gradient.addColorStop(0.5, '#00ff00');
        gradient.addColorStop(0.65, '#00ffff');
        gradient.addColorStop(0.8, '#0000ff');
        gradient.addColorStop(1, '#ff00ff');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);
        
        const multiColorTexture = new THREE.CanvasTexture(canvas);
        const multiColorMaterial = new THREE.MeshBasicMaterial({ map: multiColorTexture });
        const multiColorButton = new THREE.Mesh(multiColorGeometry, multiColorMaterial);
        
        multiColorButton.position.set(0, 0.013, 0);
        multiColorButton.userData = { 
            type: 'multiColorButton', 
            interactable: true 
        };
        
        swatchGroup.add(multiColorButton);
        
        // Add brush toggle switch in bottom right corner
        const switchBase = new THREE.CircleGeometry(0.015, 16);
        const switchBaseMaterial = new THREE.MeshBasicMaterial({ color: 0x333333 });
        const switchBaseItem = new THREE.Mesh(switchBase, switchBaseMaterial);
        switchBaseItem.rotation.x = -Math.PI / 2;
        switchBaseItem.position.set(paletteWidth * 0.4, 0.008, paletteHeight * 0.6);
        
        const switchIndicator = new THREE.CircleGeometry(0.01, 16);
        const switchIndicatorMaterial = new THREE.MeshBasicMaterial({ 
            color: this.brushEnabled ? 0x00ff00 : 0xff0000 
        });
        const switchIndicatorItem = new THREE.Mesh(switchIndicator, switchIndicatorMaterial);
        switchIndicatorItem.rotation.x = -Math.PI / 2;
        switchIndicatorItem.position.set(paletteWidth * 0.4, 0.01, paletteHeight * 0.6);
        switchIndicatorItem.userData = { 
            type: 'brushToggle', 
            interactable: true 
        };
        
        swatchGroup.add(switchBaseItem);
        swatchGroup.add(switchIndicatorItem);
        
        palette.add(swatchGroup);

        // Username label for palette
        const canvas2 = document.createElement('canvas');
        const context2 = canvas2.getContext('2d');
        canvas2.width = 256;
        canvas2.height = 32;
        context2.fillStyle = 'rgba(0,0,0,0.7)';
        context2.fillRect(0, 0, canvas2.width, canvas2.height);
        context2.fillStyle = 'white';
        context2.font = '20px Arial';
        context2.textAlign = 'center';
        context2.textBaseline = 'middle';
        context2.fillText(username, canvas2.width / 2, canvas2.height / 2);
        
        const labelTexture = new THREE.CanvasTexture(canvas2);
        const labelMaterial = new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true });
        const labelGeometry = new THREE.PlaneGeometry(0.25, 0.03);
        const label = new THREE.Mesh(labelGeometry, labelMaterial);
        label.position.set(0, 0.02, -paletteHeight * 1.1);
        label.rotation.x = -Math.PI / 2;
        palette.add(label);

        this.scene.add(palette);
        
        if (isLocalPlayer) {
            this.localPaletteObject = palette;
        }
        
        console.log(`Artistic paint palette created for ${clientId} with ${colors.length} colors and multi-color center`);
        return palette;
    }

    createColorSphere(palettePosition) {
        if (this.colorSphere) {
            this.scene.remove(this.colorSphere);
        }

        const sphereGroup = new THREE.Group();
        
        // Main color sphere with HSV color mapping
        const sphereGeometry = new THREE.SphereGeometry(0.15, 32, 16);
        
        // Create HSV color sphere texture
        const sphereCanvas = document.createElement('canvas');
        sphereCanvas.width = 512;
        sphereCanvas.height = 256;
        const sphereCtx = sphereCanvas.getContext('2d');
        
        // Create HSV color mapping
        for (let y = 0; y < 256; y++) {
            for (let x = 0; x < 512; x++) {
                const hue = (x / 512) * 360;
                const saturation = 1 - (y / 256);
                const value = 1;
                
                const rgb = this.hsvToRgb(hue, saturation, value);
                sphereCtx.fillStyle = `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
                sphereCtx.fillRect(x, y, 1, 1);
            }
        }
        
        const sphereTexture = new THREE.CanvasTexture(sphereCanvas);
        const sphereMaterial = new THREE.MeshBasicMaterial({ 
            map: sphereTexture,
            transparent: true,
            opacity: 0.9
        });
        const colorSphere = new THREE.Mesh(sphereGeometry, sphereMaterial);
        
        // Position above palette
        colorSphere.position.set(0, 0, 0);
        colorSphere.userData = { 
            type: 'colorSphere',
            grabbable: true,
            interactable: true
        };
        
        sphereGroup.add(colorSphere);
        
        // Add selection indicator
        const indicatorGeometry = new THREE.RingGeometry(0.005, 0.01, 8);
        const indicatorMaterial = new THREE.MeshBasicMaterial({ 
            color: 0xffffff,
            transparent: true,
            opacity: 0.8
        });
        const indicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial);
        indicator.position.set(0, 0.151, 0);
        indicator.userData = { type: 'colorIndicator' };
        sphereGroup.add(indicator);
        
        // Position the whole group above the palette
        sphereGroup.position.set(
            palettePosition.x,
            palettePosition.y + 0.3,
            palettePosition.z
        );
        
        sphereGroup.userData = {
            type: 'colorSphereGroup',
            grabbable: true
        };
        
        this.scene.add(sphereGroup);
        this.colorSphere = sphereGroup;
        this.colorSphereVisible = true;
        
        console.log('Color sphere created above palette');
        return sphereGroup;
    }

    hsvToRgb(h, s, v) {
        const c = v * s;
        const x = c * (1 - Math.abs((h / 60) % 2 - 1));
        const m = v - c;
        
        let r, g, b;
        
        if (h >= 0 && h < 60) {
            r = c; g = x; b = 0;
        } else if (h >= 60 && h < 120) {
            r = x; g = c; b = 0;
        } else if (h >= 120 && h < 180) {
            r = 0; g = c; b = x;
        } else if (h >= 180 && h < 240) {
            r = 0; g = x; b = c;
        } else if (h >= 240 && h < 300) {
            r = x; g = 0; b = c;
        } else {
            r = c; g = 0; b = x;
        }
        
        return {
            r: Math.round((r + m) * 255),
            g: Math.round((g + m) * 255),
            b: Math.round((b + m) * 255)
        };
    }

    selectColorFromSphere(intersectionPoint) {
        if (!this.colorSphere) return;
        
        // Convert intersection point to spherical coordinates
        const localPoint = this.colorSphere.children[0].worldToLocal(intersectionPoint.clone());
        const spherical = new THREE.Spherical().setFromVector3(localPoint);
        
        // Map spherical coordinates to HSV
        const hue = ((spherical.theta + Math.PI) / (2 * Math.PI)) * 360;
        const saturation = 1 - (spherical.phi / Math.PI);
        const value = 1;
        
        // Convert to RGB
        const rgb = this.hsvToRgb(hue, saturation, value);
        const color = (rgb.r << 16) | (rgb.g << 8) | rgb.b;
        
        this.selectColor(color);
        
        // Update a random swatch with the new color
        if (this.localPaletteObject) {
            const swatches = [];
            this.localPaletteObject.traverse(child => {
                if (child.userData.type === 'colorSwatch') {
                    swatches.push(child);
                }
            });
            
            if (swatches.length > 0) {
                const randomSwatch = swatches[Math.floor(Math.random() * swatches.length)];
                randomSwatch.material.color.setHex(color);
                randomSwatch.userData.color = color;
                console.log(`Updated swatch with new color: #${color.toString(16).padStart(6, '0')}`);
            }
        }
        
        // Hide color sphere after selection
        this.hideColorSphere();
    }

    hideColorSphere() {
        if (this.colorSphere) {
            this.scene.remove(this.colorSphere);
            this.colorSphere = null;
            this.colorSphereVisible = false;
            console.log('Color sphere hidden');
        }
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
        const touchThreshold = 0.02;
        
        allPalettes.forEach(palette => {
            if (!palette) return;

            const isLocal = this.localPaletteObject === palette;
            if (!isLocal) return;
            
            const paletteDistance = fingerTipPosition.distanceTo(palette.position);
            if (paletteDistance < 0.4) {
                palette.children[0].children.forEach(item => {
                    if (item.userData.type === 'colorSwatch') {
                        const worldPos = new THREE.Vector3();
                        item.getWorldPosition(worldPos);
                        
                        const swatchDistance = fingerTipPosition.distanceTo(worldPos);
                        if (swatchDistance < touchThreshold) {
                            const touchKey = `${handedness}_${item.userData.color}`;
                            const lastTouchTime = this.lastColorTouch.get(touchKey) || 0;
                            const now = Date.now();
                            
                            if (now - lastTouchTime > 300) {
                                console.log(`${handedness} finger touched color swatch: #${item.userData.color.toString(16).padStart(6, '0')}`);
                                this.selectColor(item.userData.color);
                                this.lastColorTouch.set(touchKey, now);
                            }
                        }
                    } else if (item.userData.type === 'multiColorButton') {
                        const worldPos = new THREE.Vector3();
                        item.getWorldPosition(worldPos);
                        
                        const buttonDistance = fingerTipPosition.distanceTo(worldPos);
                        if (buttonDistance < touchThreshold) {
                            const now = Date.now();
                            if (now - this.lastMultiColorTouch > 500) {
                                console.log(`${handedness} finger touched multi-color button`);
                                if (!this.colorSphereVisible) {
                                    this.createColorSphere(palette.position);
                                } else {
                                    this.hideColorSphere();
                                }
                                this.lastMultiColorTouch = now;
                            }
                        }
                    } else if (item.userData.type === 'brushToggle') {
                        const worldPos = new THREE.Vector3();
                        item.getWorldPosition(worldPos);
                        
                        const toggleDistance = fingerTipPosition.distanceTo(worldPos);
                        if (toggleDistance < touchThreshold) {
                            const touchKey = `${handedness}_brushToggle`;
                            const lastTouchTime = this.lastToggleTouch.get(touchKey) || 0;
                            const now = Date.now();
                            
                            if (now - lastTouchTime > 300) {
                                this.toggleBrush();
                                this.lastToggleTouch.set(touchKey, now);
                            }
                        }
                    }
                });
                
                // Check for color sphere interaction
                if (this.colorSphere && this.colorSphereVisible) {
                    const sphereWorldPos = new THREE.Vector3();
                    this.colorSphere.children[0].getWorldPosition(sphereWorldPos);
                    const sphereDistance = fingerTipPosition.distanceTo(sphereWorldPos);
                    
                    if (sphereDistance < 0.16) { // Within sphere radius
                        this.selectColorFromSphere(fingerTipPosition);
                    }
                }
            }
        });
    }

    checkColorSwatchTap(palette, position) {
        if (!palette) return;

        const isLocal = this.localPaletteObject === palette;
        if (!isLocal) return;
        
        palette.children[0].children.forEach(item => {
            if (item.userData.type === 'colorSwatch') {
                const worldPos = new THREE.Vector3();
                item.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.025) {
                    this.selectColor(item.userData.color);
                }
            } else if (item.userData.type === 'multiColorButton') {
                const worldPos = new THREE.Vector3();
                item.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.04) {
                    if (!this.colorSphereVisible) {
                        this.createColorSphere(palette.position);
                    } else {
                        this.hideColorSphere();
                    }
                }
            } else if (item.userData.type === 'brushToggle') {
                const worldPos = new THREE.Vector3();
                item.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.02) {
                    this.toggleBrush();
                }
            }
        });
        
        // Check color sphere tap
        if (this.colorSphere && this.colorSphereVisible) {
            const sphereWorldPos = new THREE.Vector3();
            this.colorSphere.children[0].getWorldPosition(sphereWorldPos);
            
            if (position.distanceTo(sphereWorldPos) < 0.16) {
                this.selectColorFromSphere(position);
            }
        }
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