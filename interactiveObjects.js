import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        this.grabbedObjects = new Map(); // Track what each hand is holding
        this.selectedColor = 0xff0000; // Default red
        this.brushSize = 0.01;
        this.drawingPoints = [];
        this.drawingMaterial = new THREE.LineBasicMaterial({ 
            color: this.selectedColor,
            linewidth: 2
        });
        
        // Drawing state
        this.isDrawing = false;
        this.currentStroke = [];
        this.strokes = [];
        this.currentStrokeId = null;
        
        // Multiplayer support
        this.multiplayerManager = null;
        this.remoteStrokes = new Map(); // Track remote player strokes
        
        this.createPaintPalette();
        this.createPaintBrush();
        this.setupEventListeners();
    }

    setMultiplayerManager(multiplayerManager) {
        this.multiplayerManager = multiplayerManager;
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
        
        palette.add(swatchGroup);
        this.scene.add(palette);
        this.objects.push(palette);
        
        console.log('Paint palette created with', colors.length, 'colors');
    }

    createPaintBrush() {
        const brushGroup = new THREE.Group();
        
        // Brush handle
        const handleGeometry = new THREE.CylinderGeometry(0.008, 0.012, 0.15, 8);
        const handleMaterial = new THREE.MeshBasicMaterial({ color: 0x8B4513 });
        const handle = new THREE.Mesh(handleGeometry, handleMaterial);
        
        // Brush ferrule (metal part)
        const ferruleGeometry = new THREE.CylinderGeometry(0.012, 0.015, 0.03, 8);
        const ferruleMaterial = new THREE.MeshBasicMaterial({ color: 0x808080 });
        const ferrule = new THREE.Mesh(ferruleGeometry, ferruleMaterial);
        ferrule.position.y = 0.09;
        
        // Brush bristles
        const bristleGeometry = new THREE.CylinderGeometry(0.001, 0.015, 0.04, 8);
        const bristleMaterial = new THREE.MeshBasicMaterial({ color: 0x654321 });
        const bristles = new THREE.Mesh(bristleGeometry, bristleMaterial);
        bristles.position.y = 0.115;
        
        brushGroup.add(handle);
        brushGroup.add(ferrule);
        brushGroup.add(bristles);
        
        brushGroup.position.set(-0.2, 1.0, -0.3); // Moved closer to player
        brushGroup.userData = { 
            type: 'paintbrush', 
            grabbable: true,
            hasPaint: false,
            paintColor: 0xff0000
        };
        
        this.scene.add(brushGroup);
        this.objects.push(brushGroup);
        
        console.log('Paint brush created');
    }

    setupEventListeners() {
        // Listen for grab events
        document.addEventListener('controllerGrab', (event) => {
            this.onGrab(event.detail.handedness, 'controller', event.detail);
        });
        
        document.addEventListener('controllerRelease', (event) => {
            this.onRelease(event.detail.handedness, 'controller');
        });
        
        document.addEventListener('handPinch', (event) => {
            // A tap is a pinch that starts and ends quickly. We can detect tap on pinch end.
            this.checkForColorTapOnPinchEnd(event.detail.handedness, event.detail.position);
            
            // For grabbing, we still listen on pinch start
            this.onGrab(event.detail.handedness, 'hand', event.detail);
        });
        
        document.addEventListener('handPinchEnd', (event) => {
            this.onRelease(event.detail.handedness, 'hand');
            // Check for tap on release
            this.checkForColorTapOnPinchEnd(event.detail.handedness, event.detail.position, event.detail.duration);
        });

        // Listen for quick tap events for color selection
        document.addEventListener('handPinch', (event) => {
            // Quick tap detection - check if near palette but don't grab it
            setTimeout(() => {
                this.checkForColorTap(event.detail.handedness, event.detail.position);
            }, 50); // Small delay to see if it's a quick tap vs hold
        });

        // Listen for remote drawing events
        document.addEventListener('remoteStrokeStart', (event) => {
            this.handleRemoteStrokeStart(event.detail);
        });

        document.addEventListener('remoteStrokePoint', (event) => {
            this.handleRemoteStrokePoint(event.detail);
        });

        document.addEventListener('remoteStrokeEnd', (event) => {
            this.handleRemoteStrokeEnd(event.detail);
        });
    }

    onGrab(handedness, inputType, detail) {
        // If hand is already grabbing something, do not initiate another grab.
        if (this.grabbedObjects.has(handedness)) return;

        const grabPosition = inputType === 'hand' ? detail.position : this.getControllerPosition(handedness);
        if (!grabPosition) return;
        
        let closestObject = null;
        let closestDistance = Infinity;
        
        this.objects.forEach(obj => {
            if (obj.userData.grabbable) {
                const distance = this.distanceToGrabbable(grabPosition, obj);
                if (distance < 0.2 && distance < closestDistance) {
                    closestObject = obj;
                    closestDistance = distance;
                }
            }
        });
        
        if (closestObject) {
            this.grabbedObjects.set(handedness, closestObject);
            console.log(`${handedness} grabbed ${closestObject.userData.type}`);
            
            // Store the offset from the object's center to the grab point
            const offset = closestObject.position.clone().sub(grabPosition);
            closestObject.userData.grabOffset = offset;
            
            // Remove color swatch interaction from grab - palette is just for moving now
            // Color selection will be handled by tap detection
        }
    }

    onRelease(handedness, inputType) {
        const grabbedObject = this.grabbedObjects.get(handedness);
        if (grabbedObject) {
            console.log(`${handedness} released ${grabbedObject.userData.type}`);
            
            // Clear grab offset
            if (grabbedObject.userData.grabOffset) {
                delete grabbedObject.userData.grabOffset;
            }
            
            this.grabbedObjects.delete(handedness);
            
            // Stop drawing if releasing brush
            if (grabbedObject.userData.type === 'paintbrush') {
                this.stopDrawing();
            }
        }
    }

    checkForColorTapOnPinchEnd(handedness, position, duration) {
        // Only trigger for quick taps (short duration pinch)
        // Duration is passed from handPinchEnd event. If undefined, it's not a valid tap check.
        const tapDurationThreshold = 200; // E.g., less than 200ms is a tap
        if (duration === undefined || duration > tapDurationThreshold) {
            return;
        }

        // Only check for color taps if hand is not currently grabbing an object
        if (this.grabbedObjects.has(handedness)) return;

        // Check if position is near the palette
        this.objects.forEach(obj => {
            if (obj.userData.type === 'palette') {
                const distance = position.distanceTo(obj.position);
                if (distance < 0.3) {
                    this.checkColorSwatchTap(position, obj);
                }
            }
        });
    }

    checkFingerTouchColorSelection(handedness, fingerTipPosition) {
        // Only check for color touch if hand is not currently grabbing an object
        if (this.grabbedObjects.has(handedness)) return;

        const touchThreshold = 0.02; // Distance threshold for touch detection
        
        // Check if finger tip is near the palette
        this.objects.forEach(obj => {
            if (obj.userData.type === 'palette') {
                const paletteDistance = fingerTipPosition.distanceTo(obj.position);
                if (paletteDistance < 0.3) {
                    // Check each color swatch
                    obj.children[0].children.forEach(swatch => {
                        if (swatch.userData.type === 'colorSwatch') {
                            const worldPos = new THREE.Vector3();
                            swatch.getWorldPosition(worldPos);
                            
                            const swatchDistance = fingerTipPosition.distanceTo(worldPos);
                            if (swatchDistance < touchThreshold) {
                                // Check if this is a new touch (not continuous touching)
                                const touchKey = `${handedness}_${swatch.userData.color}`;
                                const lastTouchTime = this.lastColorTouch?.get(touchKey) || 0;
                                const now = Date.now();
                                
                                // Only trigger color selection if enough time has passed since last touch
                                if (now - lastTouchTime > 300) { // 300ms cooldown
                                    console.log(`${handedness} finger touched color swatch: #${swatch.userData.color.toString(16).padStart(6, '0')}`);
                                    this.selectColor(swatch.userData.color);
                                    
                                    // Store last touch time
                                    if (!this.lastColorTouch) {
                                        this.lastColorTouch = new Map();
                                    }
                                    this.lastColorTouch.set(touchKey, now);
                                }
                            }
                        }
                    });
                }
            }
        });
    }

    checkForColorTap(handedness, position) {
        // Only check for color taps if hand is not currently grabbing the palette
        if (this.grabbedObjects.has(handedness)) return;
        
        // Check if position is near the palette
        this.objects.forEach(obj => {
            if (obj.userData.type === 'palette') {
                const distance = position.distanceTo(obj.position);
                if (distance < 0.3) {
                    this.checkColorSwatchTap(position, obj);
                }
            }
        });
    }

    checkColorSwatchTap(position, palette) {
        // Check if tapping near a color swatch
        palette.children[0].children.forEach(swatch => {
            if (swatch.userData.type === 'colorSwatch') {
                const worldPos = new THREE.Vector3();
                swatch.getWorldPosition(worldPos);
                
                if (position.distanceTo(worldPos) < 0.03) { // Use a smaller threshold for tapping
                    this.selectColor(swatch.userData.color);
                }
            }
        });
    }

    selectColor(color) {
        this.selectedColor = color;
        console.log(`Color selected: #${color.toString(16).padStart(6, '0')}`);
        
        // Update brush paint color if brush is held
        this.grabbedObjects.forEach(obj => {
            if (obj.userData.type === 'paintbrush') {
                obj.userData.hasPaint = true;
                obj.userData.paintColor = color;
                
                // Visual feedback - change brush ferrule color slightly
                obj.children[1].material.color.setHex(color);
            }
        });
        
        // Update drawing material
        this.drawingMaterial.color.setHex(color);
    }

    getControllerPosition(handedness) {
        // Get controller position from scene manager
        const controllers = this.scene.children.filter(child => 
            child.userData && child.userData.isController && child.userData.handedness === handedness
        );
        
        if (controllers.length > 0) {
            return controllers[0].position.clone();
        }
        
        return null;
    }

    update(time) {
        // Update grabbed object positions
        this.grabbedObjects.forEach((object, handedness) => {
            const newPosition = this.getHandPosition(handedness);
            if (newPosition) {
                // Apply grab offset
                if (object.userData.grabOffset) {
                    object.position.copy(newPosition.clone().add(object.userData.grabOffset));
                } else {
                    object.position.copy(newPosition);
                }
                
                // Handle drawing with paintbrush
                if (object.userData.type === 'paintbrush' && object.userData.hasPaint) {
                    this.updateDrawing(newPosition, object.userData.paintColor);
                }
            }
        });
    }

    getHandPosition(handedness) {
        // Try to get hand position from hand tracking first
        const handTracker = window.handTracker; // Access global hand tracker if available
        if (handTracker) {
            const pinchPos = handTracker.getLastPinchPosition(handedness);
            if (pinchPos) return pinchPos;
        }
        
        // Fallback to controller position
        return this.getControllerPosition(handedness);
    }

    distanceToGrabbable(point, object) {
        if (object.userData.type === 'palette' && object.userData.size) {
            const halfSize = object.userData.size.clone().multiplyScalar(0.5);
            const box = new THREE.Box3().setFromCenterAndSize(object.position, object.userData.size);
            return box.distanceToPoint(point);
        }
        // Default to center distance for other objects
        return point.distanceTo(object.position);
    }

    updateDrawing(brushPosition, color) {
        if (!this.isDrawing) {
            this.startDrawing(brushPosition, color);
        } else {
            this.continueDrawing(brushPosition);
        }
    }

    startDrawing(startPosition, color) {
        this.isDrawing = true;
        this.currentStroke = [startPosition.clone()];
        this.currentStrokeId = `${Date.now()}_${Math.random()}`;
        
        console.log('Started drawing stroke with color:', color);

        // Broadcast to multiplayer if available
        if (this.multiplayerManager) {
            this.multiplayerManager.broadcastStrokeStart(startPosition, color, this.currentStrokeId);
        }
    }

    continueDrawing(position) {
        if (this.currentStroke.length > 0) {
            const lastPoint = this.currentStroke[this.currentStroke.length - 1];
            const distance = position.distanceTo(lastPoint);
            
            // Only add point if moved enough to avoid too many points
            if (distance > 0.005) {
                this.currentStroke.push(position.clone());
                this.renderStroke();

                // Broadcast to multiplayer if available
                if (this.multiplayerManager) {
                    this.multiplayerManager.broadcastStrokePoint(position);
                }
            }
        }
    }

    stopDrawing() {
        if (this.isDrawing && this.currentStroke.length > 1) {
            // Create permanent stroke line before clearing current stroke
            const permanentGeometry = new THREE.BufferGeometry().setFromPoints(this.currentStroke);
            const permanentLine = new THREE.Line(permanentGeometry, this.drawingMaterial.clone());
            permanentLine.name = `permanentStroke_${Date.now()}_${Math.random()}`;
            this.scene.add(permanentLine);
            
            this.strokes.push([...this.currentStroke]);
            console.log('Finished stroke with', this.currentStroke.length, 'points');

            // Broadcast to multiplayer if available
            if (this.multiplayerManager) {
                this.multiplayerManager.broadcastStrokeEnd();
            }
        }
        
        // Remove the temporary current stroke line
        const existingLine = this.scene.getObjectByName('currentStroke');
        if (existingLine) {
            this.scene.remove(existingLine);
        }
        
        this.isDrawing = false;
        this.currentStroke = [];
        this.currentStrokeId = null;
    }

    renderStroke() {
        if (this.currentStroke.length < 2) return;
        
        // Remove previous stroke line if it exists
        const existingLine = this.scene.getObjectByName('currentStroke');
        if (existingLine) {
            this.scene.remove(existingLine);
        }
        
        // Create new line for current stroke
        const geometry = new THREE.BufferGeometry().setFromPoints(this.currentStroke);
        const line = new THREE.Line(geometry, this.drawingMaterial.clone());
        line.name = 'currentStroke';
        this.scene.add(line);
    }

    onPinchInteraction(position, handedness) {
        // This function is called on continuous pinch.
        // We only want to select color on tap, which is handled on pinch end.
        // So, we don't need to do anything here for color selection.
    }

    onSelectStart(controllerId) {
        console.log(`Controller ${controllerId} select start`);
        // Could trigger grab here too
    }

    onSelectEnd(controllerId) {
        console.log(`Controller ${controllerId} select end`);
        // Could trigger release here too
    }

    changeRandomObjectColor() {
        // Change palette or brush color randomly
        const randomColor = Math.random() * 0xffffff;
        this.selectColor(randomColor);
    }

    handleRemoteStrokeStart(detail) {
        const { strokeId, position, color, clientId, username } = detail;
        
        console.log(`Remote stroke started by ${username}:`, strokeId);
        
        // Create new stroke for remote player
        const strokePoints = [new THREE.Vector3(position.x, position.y, position.z)];
        const material = new THREE.LineBasicMaterial({ 
            color: color,
            linewidth: 2
        });
        
        this.remoteStrokes.set(strokeId, {
            points: strokePoints,
            material: material,
            clientId: clientId,
            line: null
        });
    }

    handleRemoteStrokePoint(detail) {
        const { position, clientId } = detail;
        
        // Find the active stroke for this client
        let activeStroke = null;
        for (const [strokeId, stroke] of this.remoteStrokes.entries()) {
            if (stroke.clientId === clientId && !stroke.finished) {
                activeStroke = stroke;
                break;
            }
        }
        
        if (activeStroke) {
            activeStroke.points.push(new THREE.Vector3(position.x, position.y, position.z));
            this.renderRemoteStroke(activeStroke);
        }
    }

    handleRemoteStrokeEnd(detail) {
        const { clientId } = detail;
        
        // Mark stroke as finished for this client
        for (const [strokeId, stroke] of this.remoteStrokes.entries()) {
            if (stroke.clientId === clientId && !stroke.finished) {
                stroke.finished = true;
                console.log(`Remote stroke finished:`, strokeId);
                break;
            }
        }
    }

    renderRemoteStroke(stroke) {
        if (stroke.points.length < 2) return;
        
        // Remove previous line if it exists
        if (stroke.line) {
            this.scene.remove(stroke.line);
        }
        
        // Create new line for remote stroke
        const geometry = new THREE.BufferGeometry().setFromPoints(stroke.points);
        const line = new THREE.Line(geometry, stroke.material);
        line.name = `remoteStroke_${stroke.clientId}`;
        stroke.line = line;
        this.scene.add(line);
    }
}