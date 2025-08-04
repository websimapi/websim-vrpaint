import * as THREE from 'three';

export class HandTracking {
    constructor() {
        this.pinchStates = new Map(); // Track pinch state for each hand
        this.pinchThreshold = 0.04; // Distance threshold for pinch detection
        this.lastPinchPositions = new Map(); // Store last pinch positions
        this.pinchStartTime = new Map(); // Track when pinch started
        this.minPinchDuration = 100; // Minimum pinch duration in ms
        
        // Hand tracking data for multiplayer - increased frequency
        this.handJointData = new Map(); // Store joint positions for each hand
        this.lastHandUpdate = new Map(); // Per-hand update tracking instead of global
        this.handUpdateInterval = 16; // Update every 16ms (~60fps, was 30ms)
        
        // Input source tracking
        this.lastHandSourceCheck = 0;
        this.handSourceCheckInterval = 2000; // Check every 2 seconds
        
        // Mobile hand tracking
        this.isMobile = this.detectMobile();
        this.mobileHandTracking = null;
        this.camera = null;
        this.hands = null;
        this.cameraActive = false;
        this.isVRMode = false;
        
        if (this.isMobile) {
            this.initializeMobileHandTracking();
        }
    }

    detectMobile() {
        return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
               (navigator.maxTouchPoints && navigator.maxTouchPoints > 2);
    }

    async initializeMobileHandTracking() {
        try {
            console.log('Initializing mobile hand tracking...');
            
            // Show mobile UI
            const mobileUI = document.getElementById('mobile-hand-ui');
            if (mobileUI) {
                mobileUI.style.display = 'block';
            }
            
            // Initialize MediaPipe Hands
            this.hands = new window.Hands({
                locateFile: (file) => {
                    return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
                }
            });
            
            this.hands.setOptions({
                maxNumHands: 2,
                modelComplexity: 1,
                minDetectionConfidence: 0.5,
                minTrackingConfidence: 0.5
            });
            
            this.hands.onResults((results) => {
                this.processMobileHandResults(results);
            });
            
            // Set up camera
            await this.setupMobileCamera();
            
            // Set up UI controls
            this.setupMobileUI();
            
            console.log('Mobile hand tracking initialized successfully');
            
        } catch (error) {
            console.error('Failed to initialize mobile hand tracking:', error);
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = 'Hand tracking failed to initialize';
            }
        }
    }

    async setupMobileCamera() {
        try {
            const videoElement = document.getElementById('mobile-camera');
            
            // Request camera permissions explicitly
            const stream = await navigator.mediaDevices.getUserMedia({ 
                video: { 
                    facingMode: 'user',
                    width: { ideal: 640 },
                    height: { ideal: 480 }
                }
            });
            
            this.camera = new window.Camera(videoElement, {
                onFrame: async () => {
                    if (this.cameraActive && this.hands) {
                        try {
                            await this.hands.send({ image: videoElement });
                        } catch (error) {
                            console.error('Error sending frame to MediaPipe:', error);
                        }
                    }
                },
                width: 640,
                height: 480
            });
            
            // Update status
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = 'Camera ready - Click toggle to start';
            }
            
            console.log('Mobile camera setup successful');
            
        } catch (error) {
            console.error('Failed to setup mobile camera:', error);
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = `Camera error: ${error.message}`;
            }
            
            // Try alternative camera setup
            this.setupFallbackCamera();
        }
    }

    async setupFallbackCamera() {
        try {
            console.log('Attempting fallback camera setup...');
            const videoElement = document.getElementById('mobile-camera');
            
            // Direct video stream setup as fallback
            const stream = await navigator.mediaDevices.getUserMedia({ 
                video: { facingMode: 'user' }
            });
            
            videoElement.srcObject = stream;
            
            // Manual frame processing
            const processFrame = async () => {
                if (this.cameraActive && this.hands && videoElement.readyState === 4) {
                    try {
                        await this.hands.send({ image: videoElement });
                    } catch (error) {
                        console.error('Error in fallback frame processing:', error);
                    }
                }
                if (this.cameraActive) {
                    requestAnimationFrame(processFrame);
                }
            };
            
            this.camera = {
                start: async () => {
                    this.cameraActive = true;
                    await videoElement.play();
                    processFrame();
                },
                stop: () => {
                    this.cameraActive = false;
                    videoElement.pause();
                    if (stream) {
                        stream.getTracks().forEach(track => track.stop());
                    }
                }
            };
            
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = 'Fallback camera ready - Click toggle to start';
            }
            
        } catch (error) {
            console.error('Fallback camera setup also failed:', error);
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = 'Camera access denied or unavailable';
            }
        }
    }

    setupMobileUI() {
        const toggleButton = document.getElementById('toggle-camera');
        const videoElement = document.getElementById('mobile-camera');
        const statusEl = document.getElementById('hand-tracking-status');
        
        if (toggleButton) {
            toggleButton.addEventListener('click', async () => {
                if (!this.cameraActive) {
                    try {
                        await this.camera.start();
                        this.cameraActive = true;
                        toggleButton.textContent = 'Stop Camera';
                        videoElement.classList.add('active');
                        if (statusEl) {
                            statusEl.textContent = 'Hand tracking active';
                        }
                    } catch (error) {
                        console.error('Failed to start camera:', error);
                        if (statusEl) {
                            statusEl.textContent = 'Failed to start camera';
                        }
                    }
                } else {
                    this.camera.stop();
                    this.cameraActive = false;
                    toggleButton.textContent = 'Start Camera';
                    videoElement.classList.remove('active');
                    if (statusEl) {
                        statusEl.textContent = 'Hand tracking stopped';
                    }
                }
            });
        }
    }

    processMobileHandResults(results) {
        if (!results.multiHandLandmarks || !this.cameraActive) return;
        
        const timestamp = Date.now();
        
        // Clear previous hand states
        this.handJointData.clear();
        
        // Process each detected hand
        for (let i = 0; i < results.multiHandLandmarks.length; i++) {
            const landmarks = results.multiHandLandmarks[i];
            const handedness = results.multiHandedness[i].label.toLowerCase();
            
            // Convert MediaPipe landmarks to our joint format
            const jointData = this.convertMediaPipeLandmarks(landmarks);
            
            // Store hand data
            this.handJointData.set(handedness, jointData);
            
            // Process hand gestures
            this.processMobileHandGestures(handedness, landmarks, timestamp);
            
            // Broadcast hand tracking data
            this.broadcastMobileHandData(handedness, jointData, timestamp);
        }
    }

    convertMediaPipeLandmarks(landmarks) {
        const jointData = {};
        const jointMapping = {
            0: 'wrist',
            1: 'thumb-metacarpal',
            2: 'thumb-phalanx-proximal',
            3: 'thumb-phalanx-distal',
            4: 'thumb-tip',
            5: 'index-finger-metacarpal',
            6: 'index-finger-phalanx-proximal',
            7: 'index-finger-phalanx-intermediate',
            8: 'index-finger-phalanx-distal',
            9: 'index-finger-tip',
            10: 'middle-finger-metacarpal',
            11: 'middle-finger-phalanx-proximal',
            12: 'middle-finger-phalanx-intermediate',
            13: 'middle-finger-phalanx-distal',
            14: 'middle-finger-tip',
            15: 'ring-finger-metacarpal',
            16: 'ring-finger-phalanx-proximal',
            17: 'ring-finger-phalanx-intermediate',
            18: 'ring-finger-phalanx-distal',
            19: 'ring-finger-tip',
            20: 'pinky-finger-metacarpal',
            21: 'pinky-finger-phalanx-proximal',
            22: 'pinky-finger-phalanx-intermediate',
            23: 'pinky-finger-phalanx-distal',
            24: 'pinky-finger-tip'
        };
        
        landmarks.forEach((landmark, index) => {
            const jointName = jointMapping[index];
            if (jointName) {
                // Convert normalized coordinates to world space
                // MediaPipe gives normalized coordinates (0-1), we need to convert to 3D space
                const worldX = (landmark.x - 0.5) * 4; // Increase scale for better visibility
                const worldY = (0.5 - landmark.y) * 3 + 1.6; // Flip Y, scale, and position at eye level
                const worldZ = (landmark.z || 0) * -2 - 1; // Move in front of user
                
                jointData[jointName] = {
                    position: {
                        x: worldX,
                        y: worldY,
                        z: worldZ
                    },
                    rotation: {
                        x: 0,
                        y: 0,
                        z: 0,
                        w: 1
                    }
                };
            }
        });
        
        return jointData;
    }

    processMobileHandGestures(handedness, landmarks, timestamp) {
        // Get thumb tip and index finger tip for pinch detection
        const thumbTip = landmarks[4];
        const indexTip = landmarks[8];
        
        if (thumbTip && indexTip) {
            // Calculate distance between fingertips
            const dx = thumbTip.x - indexTip.x;
            const dy = thumbTip.y - indexTip.y;
            const dz = (thumbTip.z || 0) - (indexTip.z || 0);
            const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
            
            const wasPinching = this.pinchStates.get(handedness) || false;
            const isPinching = distance < 0.08; // Adjusted threshold for mobile
            
            // Calculate pinch position in world space (consistent with conversion)
            const pinchPosition = new THREE.Vector3(
                ((thumbTip.x + indexTip.x) / 2 - 0.5) * 4,
                (0.5 - (thumbTip.y + indexTip.y) / 2) * 3 + 1.6,
                ((thumbTip.z || 0) + (indexTip.z || 0)) / 2 * -2 - 1
            );
            
            if (isPinching && !wasPinching) {
                // Pinch started
                this.pinchStartTime.set(handedness, timestamp);
                this.lastPinchPositions.set(handedness, pinchPosition.clone());
                
                console.log(`Mobile ${handedness} hand pinch started at position:`, pinchPosition);
                
                document.dispatchEvent(new CustomEvent('handPinch', {
                    detail: { 
                        handedness, 
                        position: pinchPosition.clone(),
                        strength: Math.max(0, 1 - (distance / 0.08)),
                        timestamp: timestamp
                    }
                }));
                
            } else if (!isPinching && wasPinching) {
                // Pinch ended
                const pinchStartTime = this.pinchStartTime.get(handedness) || timestamp;
                const pinchDuration = timestamp - pinchStartTime;
                
                console.log(`Mobile ${handedness} hand pinch ended after ${pinchDuration}ms`);
                
                const pinchPosition = this.lastPinchPositions.get(handedness) || new THREE.Vector3();
                
                document.dispatchEvent(new CustomEvent('handPinchEnd', {
                    detail: { 
                        handedness,
                        position: pinchPosition.clone(),
                        duration: pinchDuration,
                        timestamp: timestamp
                    }
                }));
                
                this.pinchStartTime.delete(handedness);
                
            } else if (isPinching && wasPinching) {
                // Pinch continuing
                this.lastPinchPositions.set(handedness, pinchPosition.clone());
            }
            
            this.pinchStates.set(handedness, isPinching);
        }
    }

    broadcastMobileHandData(handedness, jointData, timestamp) {
        const lastUpdate = this.lastHandUpdate.get(handedness) || 0;
        if (timestamp - lastUpdate < this.handUpdateInterval) return;
        
        const validJointCount = Object.keys(jointData).length;
        
        if (validJointCount >= 5) { // Require more joints for mobile to ensure quality
            console.log(`[MOBILE HAND TRACKING] Broadcasting ${handedness} hand data: ${validJointCount} joints to scene`);
            
            // Store locally for visualization
            this.handJointData.set(handedness, jointData);
            
            // Broadcast to multiplayer
            document.dispatchEvent(new CustomEvent('handTrackingData', {
                detail: {
                    handedness,
                    joints: jointData,
                    timestamp: timestamp,
                    validJointCount,
                    source: 'mobile'
                }
            }));
            
            this.lastHandUpdate.set(handedness, timestamp);
            
            // Update status to show active tracking
            const statusEl = document.getElementById('hand-tracking-status');
            if (statusEl) {
                statusEl.textContent = `Tracking ${validJointCount} joints on ${handedness} hand`;
            }
        } else {
            console.log(`[MOBILE HAND TRACKING] Insufficient joints for ${handedness}: ${validJointCount}/5 minimum`);
        }
    }

    setVRMode(isVR) {
        this.isVRMode = isVR;
        
        // Hide mobile UI in VR mode
        const mobileUI = document.getElementById('mobile-hand-ui');
        if (mobileUI) {
            mobileUI.style.display = isVR ? 'none' : (this.isMobile ? 'block' : 'none');
        }
        
        // Stop mobile camera in VR mode
        if (isVR && this.cameraActive && this.camera) {
            this.camera.stop();
            this.cameraActive = false;
            const toggleButton = document.getElementById('toggle-camera');
            if (toggleButton) {
                toggleButton.textContent = 'Start Camera';
            }
        }
    }

    update(frame, xr, interactiveObjects) {
        // Only use VR hand tracking if in VR mode
        if (!this.isVRMode) return;
        
        const session = xr.getSession();
        if (!session) return;

        const timestamp = Date.now();
        
        // Periodically check for hand tracking availability
        if (timestamp - this.lastHandSourceCheck > this.handSourceCheckInterval) {
            this.checkHandTrackingAvailability(session, timestamp);
            this.lastHandSourceCheck = timestamp;
        }

        // Only proceed if we have input sources
        if (!session.inputSources || session.inputSources.length === 0) {
            return;
        }

        let handSourcesFound = 0;
        for (const inputSource of session.inputSources) {
            if (inputSource.hand) {
                handSourcesFound++;
                try {
                    this.processHandInput(inputSource, frame, xr, interactiveObjects);
                } catch (error) {
                    console.error(`[${timestamp}] Error processing hand input for ${inputSource.handedness}:`, error);
                }
            }
        }
        
        // Log if no hand sources are found periodically
        if (handSourcesFound === 0 && timestamp % 5000 < 50) {
            console.log(`[${timestamp}] No hand tracking sources available`);
        }
    }

    checkHandTrackingAvailability(session, timestamp) {
        const handSources = Array.from(session.inputSources).filter(source => source.hand);
        const controllerSources = Array.from(session.inputSources).filter(source => source.gamepad);
        
        console.log(`[${timestamp}] Hand tracking availability check:`, {
            totalInputSources: session.inputSources.length,
            handSources: handSources.length,
            controllerSources: controllerSources.length,
            handDetails: handSources.map(source => ({
                handedness: source.handedness,
                targetRayMode: source.targetRayMode
            }))
        });
        
        if (handSources.length === 0 && controllerSources.length === 0) {
            console.log(`[${timestamp}] WARNING: No input sources available. This may indicate a permission or initialization issue.`);
        }
    }

    processHandInput(inputSource, frame, xr, interactiveObjects) {
        const hand = inputSource.hand;
        const handedness = inputSource.handedness;
        
        // Get joint poses
        const indexTip = hand.get('index-finger-tip');
        const thumbTip = hand.get('thumb-tip');
        const wrist = hand.get('wrist');
        const indexProximal = hand.get('index-finger-phalanx-proximal');

        if (indexTip && thumbTip && wrist) {
            const refSpace = xr.getReferenceSpace();
            const indexPose = frame.getJointPose(indexTip, refSpace);
            const thumbPose = frame.getJointPose(thumbTip, refSpace);
            const wristPose = frame.getJointPose(wrist, refSpace);
            const indexProximalPose = indexProximal ? frame.getJointPose(indexProximal, refSpace) : null;

            if (indexPose && thumbPose && wristPose) {
                this.detectPinchGesture(
                    handedness, 
                    indexPose, 
                    thumbPose, 
                    wristPose,
                    interactiveObjects
                );
                
                this.detectPointingGesture(handedness, indexPose, wristPose);
                
                // Enhanced grab detection
                this.detectGrabGesture(handedness, indexPose, thumbPose, indexProximalPose, interactiveObjects);
                
                // Collect hand tracking data for multiplayer
                this.collectHandTrackingData(hand, handedness, frame, xr);
            }
        }
    }
    
    collectHandTrackingData(hand, handedness, frame, xr) {
        const now = Date.now();
        const lastUpdate = this.lastHandUpdate.get(handedness) || 0;
        if (now - lastUpdate < this.handUpdateInterval) return;
        
        const refSpace = xr.getReferenceSpace();
        
        // Expanded joint collection for better hand visualization
        const jointNames = [
            'wrist',
            'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
            'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
            'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
            'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
            'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip'
        ];
        
        const jointData = {};
        let validJointCount = 0;
        
        jointNames.forEach(jointName => {
            const joint = hand.get(jointName);
            if (joint) {
                const pose = frame.getJointPose(joint, refSpace);
                if (pose) {
                    jointData[jointName] = {
                        position: {
                            x: pose.transform.position.x,
                            y: pose.transform.position.y,
                            z: pose.transform.position.z
                        },
                        rotation: {
                            x: pose.transform.orientation.x,
                            y: pose.transform.orientation.y,
                            z: pose.transform.orientation.z,
                            w: pose.transform.orientation.w
                        }
                    };
                    validJointCount++;
                }
            }
        });
        
        // Send if we have at least 2 joints (even more permissive)
        if (validJointCount >= 2) {
            this.handJointData.set(handedness, jointData);
            
            console.log(`[HAND TRACKING] Collecting ${handedness} hand data: ${validJointCount} joints at ${now}`);
            
            // Dispatch hand tracking data event for multiplayer
            document.dispatchEvent(new CustomEvent('handTrackingData', {
                detail: {
                    handedness,
                    joints: jointData,
                    timestamp: now,
                    validJointCount
                }
            }));
            
            this.lastHandUpdate.set(handedness, now);
        } else {
            console.log(`[HAND TRACKING] Insufficient joints for ${handedness}: ${validJointCount}/2 minimum`);
        }
    }

    detectPinchGesture(handedness, indexPose, thumbPose, wristPose, interactiveObjects) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        // Calculate distance between fingertips
        const dx = indexPos.x - thumbPos.x;
        const dy = indexPos.y - thumbPos.y;
        const dz = indexPos.z - thumbPos.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const wasPinching = this.pinchStates.get(handedness) || false;
        const isPinching = distance < this.pinchThreshold;
        const currentTime = Date.now();

        // Calculate pinch position (midpoint between fingers)
        const pinchPosition = new THREE.Vector3(
            (indexPos.x + thumbPos.x) / 2,
            (indexPos.y + thumbPos.y) / 2,
            (indexPos.z + thumbPos.z) / 2
        );

        // Add finger touch detection for color selection
        const indexTipPosition = new THREE.Vector3(indexPos.x, indexPos.y, indexPos.z);
        this.detectFingerTouch(handedness, indexTipPosition, interactiveObjects);

        if (isPinching && !wasPinching) {
            // Pinch started
            this.pinchStartTime.set(handedness, currentTime);
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            console.log(`${handedness} hand pinch started at distance: ${distance.toFixed(4)}`);
            
            // Dispatch pinch start event (for object interaction only)
            document.dispatchEvent(new CustomEvent('handPinch', {
                detail: { 
                    handedness, 
                    position: pinchPosition.clone(),
                    strength: this.getPinchStrength(indexPose, thumbPose),
                    timestamp: currentTime
                }
            }));
            
        } else if (!isPinching && wasPinching) {
            // Pinch ended - check duration
            const pinchStartTime = this.pinchStartTime.get(handedness) || currentTime;
            const pinchDuration = currentTime - pinchStartTime;
            
            console.log(`${handedness} hand pinch ended after ${pinchDuration}ms`);
            
            const pinchPosition = this.lastPinchPositions.get(handedness) || new THREE.Vector3();

            // Always dispatch pinch end, and include duration for tap detection
            document.dispatchEvent(new CustomEvent('handPinchEnd', {
                detail: { 
                    handedness,
                    position: pinchPosition.clone(),
                    duration: pinchDuration,
                    timestamp: currentTime
                }
            }));
            
            this.pinchStartTime.delete(handedness);
            
        } else if (isPinching && wasPinching) {
            // Pinch continuing - update position
            this.lastPinchPositions.set(handedness, pinchPosition.clone());
            
            // Trigger continuous interaction
            interactiveObjects.onPinchInteraction(pinchPosition, handedness);
        }

        // Update pinch state
        this.pinchStates.set(handedness, isPinching);
    }

    detectFingerTouch(handedness, fingerTipPosition, interactiveObjects) {
        // Check if finger tip is touching a color swatch
        interactiveObjects.checkFingerTouchColorSelection(handedness, fingerTipPosition);
    }

    detectGrabGesture(handedness, indexPose, thumbPose, indexProximalPose, interactiveObjects) {
        // Enhanced grab detection using multiple finger joints
        if (!indexProximalPose) return;

        const indexTip = indexPose.transform.position;
        const thumbTip = thumbPose.transform.position;
        const indexProximal = indexProximalPose.transform.position;

        // Calculate finger curl (how bent the index finger is)
        const fingerLength = Math.sqrt(
            Math.pow(indexTip.x - indexProximal.x, 2) +
            Math.pow(indexTip.y - indexProximal.y, 2) +
            Math.pow(indexTip.z - indexProximal.z, 2)
        );

        // Calculate pinch distance
        const pinchDistance = Math.sqrt(
            Math.pow(indexTip.x - thumbTip.x, 2) +
            Math.pow(indexTip.y - thumbTip.y, 2) +
            Math.pow(indexTip.z - thumbTip.z, 2)
        );

        // Grab is detected when fingers are close together and finger is curled
        const isGrabbing = pinchDistance < this.pinchThreshold * 1.5 && fingerLength < 0.08;
        const wasGrabbing = this.pinchStates.get(`${handedness}_grab`) || false;

        if (isGrabbing && !wasGrabbing) {
            console.log(`${handedness} hand grab gesture detected`);
            // Could add additional grab-specific logic here
        }

        this.pinchStates.set(`${handedness}_grab`, isGrabbing);
    }

    detectPointingGesture(handedness, indexPose, wristPose) {
        const indexPos = indexPose.transform.position;
        const wristPos = wristPose.transform.position;

        // Calculate pointing direction
        const direction = new THREE.Vector3(
            indexPos.x - wristPos.x,
            indexPos.y - wristPos.y,
            indexPos.z - wristPos.z
        ).normalize();

        // You can use this direction vector for pointing interactions
        // For example, to highlight objects the user is pointing at
        
        // Only log when pointing significantly in a direction
        if (direction.length() > 0.5) {
            // console.log(`${handedness} hand pointing direction:`, direction);
        }
    }

    getPinchStrength(indexPose, thumbPose) {
        const indexPos = indexPose.transform.position;
        const thumbPos = thumbPose.transform.position;
        
        const dx = indexPos.x - thumbPos.x;
        const dy = indexPos.y - thumbPos.y;
        const dz = indexPos.z - thumbPos.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        
        // Return normalized pinch strength (0 = not pinching, 1 = full pinch)
        return Math.max(0, Math.min(1, 1 - (distance / this.pinchThreshold)));
    }

    isPinching(handedness) {
        return this.pinchStates.get(handedness) || false;
    }

    getLastPinchPosition(handedness) {
        return this.lastPinchPositions.get(handedness);
    }
}