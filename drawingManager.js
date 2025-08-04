import * as THREE from 'three';

export class DrawingManager {
    constructor(scene) {
        this.scene = scene;
        this.drawingMaterial = new THREE.LineBasicMaterial({ 
            color: 0xff0000,
            linewidth: 2
        });
        this.currentBrushSize = 0.01; // Default brush size
        
        // Drawing state
        this.isDrawing = false;
        this.currentStroke = [];
        this.strokes = [];
        this.currentStrokeId = null;
        
        // Multiplayer support
        this.multiplayerManager = null;
        this.remoteStrokes = new Map(); // Track remote player strokes
        
        this.setupEventListeners();
    }

    setMultiplayerManager(multiplayerManager) {
        this.multiplayerManager = multiplayerManager;
    }

    setupEventListeners() {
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

        // Listen for color changes
        document.addEventListener('colorSelected', (event) => {
            this.drawingMaterial.color.setHex(event.detail.color);
        });

        // Listen for brush size changes
        document.addEventListener('brushSizeChanged', (event) => {
            this.currentBrushSize = event.detail.size;
            console.log(`Drawing brush size updated to: ${this.currentBrushSize.toFixed(4)}`);
        });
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
            // Create permanent stroke tube before clearing current stroke
            const curve = new THREE.CatmullRomCurve3(this.currentStroke);
            const permanentGeometry = new THREE.TubeGeometry(curve, this.currentStroke.length * 2, this.currentBrushSize, 8, false);
            const permanentTube = new THREE.Mesh(permanentGeometry, this.drawingMaterial.clone());
            permanentTube.name = `permanentStroke_${Date.now()}_${Math.random()}`;
            this.scene.add(permanentTube);
            
            this.strokes.push([...this.currentStroke]);
            console.log('Finished stroke with', this.currentStroke.length, 'points and brush size', this.currentBrushSize.toFixed(4));

            // Broadcast to multiplayer if available
            if (this.multiplayerManager) {
                this.multiplayerManager.broadcastStrokeEnd();
            }
        }
        
        // Remove the temporary current stroke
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
        
        // Create tube geometry for variable width strokes
        const curve = new THREE.CatmullRomCurve3(this.currentStroke);
        const tubeGeometry = new THREE.TubeGeometry(curve, this.currentStroke.length * 2, this.currentBrushSize, 8, false);
        const tubeMaterial = this.drawingMaterial.clone();
        const tube = new THREE.Mesh(tubeGeometry, tubeMaterial);
        tube.name = 'currentStroke';
        this.scene.add(tube);
    }

    updateDrawing(brushPosition, color, brushEnabled) {
        // Only draw if brush is enabled
        if (!brushEnabled) return;
        
        if (!this.isDrawing) {
            this.startDrawing(brushPosition, color);
        } else {
            this.continueDrawing(brushPosition);
        }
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
        
        // Create tube for remote stroke (use default size for now)
        const curve = new THREE.CatmullRomCurve3(stroke.points);
        const tubeGeometry = new THREE.TubeGeometry(curve, stroke.points.length * 2, stroke.brushSize || 0.01, 8, false);
        const tube = new THREE.Mesh(tubeGeometry, stroke.material);
        tube.name = `remoteStroke_${stroke.clientId}`;
        stroke.line = tube;
        this.scene.add(tube);
    }

    isCurrentlyDrawing() {
        return this.isDrawing;
    }
}