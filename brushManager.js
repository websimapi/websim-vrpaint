import * as THREE from 'three';

export class BrushManager {
    constructor(scene) {
        this.scene = scene;
        this.brushObject = null;
    }

    createPaintBrush(clientId, isLocalPlayer) {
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
        
        // Rotate the brush to be held more naturally like a pencil
        brushGroup.rotation.x = Math.PI / 2.5 + Math.PI;
        
        brushGroup.position.set(isLocalPlayer ? -0.2 : 9999, isLocalPlayer ? 1.0 : 9999, isLocalPlayer ? -0.3 : 9999); // Position local player's brush, hide others initially
        brushGroup.userData = { 
            type: 'paintbrush', 
            grabbable: true,
            hasPaint: false,
            paintColor: 0xff0000,
            tipOffset: new THREE.Vector3(0, 0.135, 0), // Define tip offset for drawing
            clientId: clientId
        };
        
        this.scene.add(brushGroup);
        if (isLocalPlayer) {
            this.brushObject = brushGroup;
        }
        
        console.log(`Paint brush created for ${clientId}`);
        return brushGroup;
    }

    updateBrushColor(color) {
        if (this.brushObject) {
            this.brushObject.userData.hasPaint = true;
            this.brushObject.userData.paintColor = color;
            
            // Visual feedback - change brush ferrule color slightly
            this.brushObject.children[1].material.color.setHex(color);
        }
    }

    getBrushObject() {
        return this.brushObject;
    }

    hasPaint() {
        return this.brushObject?.userData.hasPaint || false;
    }

    getPaintColor() {
        return this.brushObject?.userData.paintColor || 0xff0000;
    }
}