import * as THREE from 'three';
import { PaletteManager } from './paletteManager.js';
import { BrushManager } from './brushManager.js';
import { DrawingManager } from './drawingManager.js';
import { InteractionManager } from './interactionManager.js';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        
        // Initialize managers
        this.paletteManager = new PaletteManager(scene);
        this.brushManager = new BrushManager(scene);
        this.drawingManager = new DrawingManager(scene);
        this.interactionManager = new InteractionManager(scene);
        
        // Create objects
        this.createObjects();
        this.setupEventListeners();
    }

    createObjects() {
        // Create palette and brush using managers
        const palette = this.paletteManager.createPaintPalette();
        const brush = this.brushManager.createPaintBrush();
        
        this.objects.push(palette);
        this.objects.push(brush);
    }

    setMultiplayerManager(multiplayerManager) {
        this.drawingManager.setMultiplayerManager(multiplayerManager);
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
            // Check for color tap on pinch end and handle grabbing
            this.checkForColorTapOnPinchEnd(event.detail.handedness, event.detail.position);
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

        // Listen for object movement to handle drawing
        document.addEventListener('objectMoved', (event) => {
            const { objectType, position, object } = event.detail;
            if (objectType === 'paintbrush' && object.userData.hasPaint) {
                // Calculate brush tip position in world space
                const tipOffset = object.userData.tipOffset || new THREE.Vector3(0, 0.135, 0);
                const brushTipPosition = object.localToWorld(tipOffset.clone());

                this.drawingManager.updateDrawing(
                    brushTipPosition, 
                    object.userData.paintColor,
                    this.paletteManager.isBrushEnabled()
                );
            }
        });

        // Listen for object release to stop drawing
        document.addEventListener('objectReleased', (event) => {
            const { objectType } = event.detail;
            if (objectType === 'paintbrush') {
                this.drawingManager.stopDrawing();
            }
        });

        // Listen for color selection to update brush
        document.addEventListener('colorSelected', (event) => {
            const { color } = event.detail;
            this.brushManager.updateBrushColor(color);
            
            // Update any grabbed brushes
            this.interactionManager.grabbedObjects.forEach(obj => {
                if (obj.userData.type === 'paintbrush') {
                    obj.userData.hasPaint = true;
                    obj.userData.paintColor = color;
                    obj.children[1].material.color.setHex(color);
                }
            });
        });

        // Listen for brush toggle to stop drawing if disabled
        document.addEventListener('brushToggled', (event) => {
            const { enabled } = event.detail;
            if (!enabled && this.drawingManager.isCurrentlyDrawing()) {
                this.drawingManager.stopDrawing();
            }
        });
    }

    onGrab(handedness, inputType, detail) {
        this.interactionManager.onGrab(handedness, inputType, detail, this.objects);
    }

    onRelease(handedness, inputType) {
        this.interactionManager.onRelease(handedness);
    }

    checkForColorTapOnPinchEnd(handedness, position, duration) {
        // Only trigger for quick taps (short duration pinch)
        const tapDurationThreshold = 200; // E.g., less than 200ms is a tap
        if (duration === undefined || duration > tapDurationThreshold) {
            return;
        }

        // Only check for color taps if hand is not currently grabbing an object
        if (this.interactionManager.isGrabbing(handedness)) return;

        // Check if position is near the palette
        const palette = this.paletteManager.getPaletteObject();
        if (palette) {
            const distance = position.distanceTo(palette.position);
            if (distance < 0.3) {
                this.paletteManager.checkColorSwatchTap(position);
            }
        }
    }

    checkFingerTouchColorSelection(handedness, fingerTipPosition) {
        // Only check for color touch if hand is not currently grabbing an object
        if (this.interactionManager.isGrabbing(handedness)) return;

        this.paletteManager.checkFingerTouchColorSelection(handedness, fingerTipPosition);
    }

    checkForColorTap(handedness, position) {
        // Only check for color taps if hand is not currently grabbing the palette
        if (this.interactionManager.isGrabbing(handedness)) return;
        
        // Check if position is near the palette
        const palette = this.paletteManager.getPaletteObject();
        if (palette) {
            const distance = position.distanceTo(palette.position);
            if (distance < 0.3) {
                this.paletteManager.checkColorSwatchTap(position);
            }
        }
    }

    update(time) {
        this.interactionManager.updateGrabbedObjects();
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
        this.paletteManager.selectColor(randomColor);
    }
}