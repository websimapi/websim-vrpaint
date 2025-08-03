import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        
        this.createOptimizedGridTerrain();
    }

    createOptimizedGridTerrain() {
        // Create minimal grid with solid materials only
        const gridSize = 20; // Much smaller for performance
        const divisions = 10; // Fewer divisions
        
        // Create solid wireframe grid - no transparency
        const gridHelper = new THREE.GridHelper(gridSize, divisions, 0x666666, 0x333333);
        gridHelper.position.y = -0.1; // Slightly below zero to prevent z-fighting
        gridHelper.material.transparent = false;
        gridHelper.material.opacity = 1.0;
        gridHelper.material.depthTest = true;
        gridHelper.material.depthWrite = true;
        this.scene.add(gridHelper);
        
        console.log('Ultra-simplified grid terrain created with no transparency');
    }

    update(time) {
        // No objects to update - empty implementation
    }

    onSelectStart(controllerId) {
        // No objects to select - empty implementation
        console.log(`Controller ${controllerId} select start - no interactive objects`);
    }

    onSelectEnd(controllerId) {
        // No objects to release - empty implementation
    }

    onPinchInteraction(position, handedness) {
        // No objects to interact with - empty implementation
    }

    changeRandomObjectColor() {
        // No objects to change color - empty implementation
    }
}