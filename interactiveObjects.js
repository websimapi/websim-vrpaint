import * as THREE from 'three';

export class InteractiveObjects {
    constructor(scene, controllerManager) {
        this.scene = scene;
        this.controllerManager = controllerManager;
        this.objects = [];
        
        this.createOptimizedGridTerrain();
    }

    createOptimizedGridTerrain() {
        // Completely remove grid terrain to eliminate potential artifact source
        console.log('Scene simplified - no terrain objects to prevent artifacts');
        
        // Add a simple reference plane far below if needed for spatial reference
        const planeGeometry = new THREE.PlaneGeometry(50, 50);
        const planeMaterial = new THREE.MeshBasicMaterial({ 
            color: 0x333333,
            side: THREE.DoubleSide,
            transparent: false
        });
        const plane = new THREE.Mesh(planeGeometry, planeMaterial);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = -5; // Far below user
        this.scene.add(plane);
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