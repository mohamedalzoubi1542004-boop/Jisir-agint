console.log("✅ script.js loaded successfully");

// Initialize jsPDF
const { jsPDF } = window.jspdf;

// N8N webhook URL (production endpoint)
const WEBHOOK_URL = 'http://localhost:5678/webhook/jisr-gap-analysis';  // Using permanent webhook endpoint

// CORS headers configuration
const CORS_HEADERS = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'Origin': window.location.origin || 'http://localhost:5500', // Live Server default port
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'Content-Type'
};

// Helper function for safe HTML escaping
function escapeHtml(unsafe) {
    if (unsafe == null) return '';
    return String(unsafe)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Global variables for DOM elements
let form, loadingSpinner, results, errorMessage, exportButton, tryAgainButton, submitButton;

// Initialize all event listeners when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    console.log('DOM Content Loaded - Initializing...');
    
    // Debug upskilling plan visibility
    const debugVisibility = () => {
        const el = document.querySelector('#upskillingPlan') || document.querySelector('.upskilling-section');
        if (!el) {
            console.log('⚠️ Upskilling plan element not found');
            return;
        }
        
        const cs = getComputedStyle(el);
        console.log('Upskilling Plan Debug Info:', {
            color: cs.color,
            opacity: cs.opacity,
            visibility: cs.visibility,
            display: cs.display,
            mixBlendMode: cs.mixBlendMode,
            filter: cs.filter,
            zIndex: cs.zIndex,
            backgroundColor: cs.backgroundColor,
            textContent: el.innerText.slice(0, 100) + '...'
        });

        // Force visibility if needed
        el.style.background = '#fff';
        el.style.color = '#222';
        el.style.opacity = '1';
        el.style.visibility = 'visible';
        el.style.display = 'block';
        el.style.zIndex = '2';
    };
    
    // Select all required DOM elements
    form = document.getElementById('analysisForm');
    loadingSpinner = document.getElementById('loadingSpinner');
    results = document.getElementById('results');
    errorMessage = document.getElementById('errorMessage');
    exportButton = document.getElementById('exportPdf');
    tryAgainButton = document.getElementById('tryAgain');
    submitButton = document.getElementById('submitButton');
    const dismissErrorButton = document.getElementById('dismissError');
    
    // Log found elements
    console.log('Found DOM elements:', {
        form,
        loadingSpinner,
        results,
        errorMessage,
        exportButton,
        tryAgainButton,
        submitButton,
        dismissErrorButton
    });

    if (!form) {
        console.error('Critical Error: Analysis form not found!');
        return;
    }

    // Attach event listeners
    // Initialize form submission handler
    form.addEventListener('submit', async (e) => {
        e.preventDefault(); // Prevent default form submission
        console.log("Starting form submission process");

        // Clear any existing error messages
        hideError();
        
        // Reset results section
        const results = document.getElementById('results');
        if (results) {
            results.classList.add('hidden');
        }

        // Get form elements with null checks
        const formElements = {
            university: document.getElementById('university'),
            major: document.getElementById('major'),
            graduationYear: document.getElementById('graduationYear'),
            targetCareer: document.getElementById('targetCareer'),
            language: document.getElementById('language')
        };

        // Validate all form elements exist and have values
        const missingElements = Object.entries(formElements).filter(([key, element]) => !element);
        if (missingElements.length > 0) {
            console.error('Missing form elements:', Object.fromEntries(missingElements));
            showError('Some form fields are missing. Please refresh the page and try again.');
            return;
        }

        // Validate all fields have values
        const formData = {};
        const emptyFields = [];
        
        Object.entries(formElements).forEach(([key, element]) => {
            const value = element.value.trim();
            if (!value) {
                emptyFields.push(key);
            }
            formData[key] = value;
        });

        if (emptyFields.length > 0) {
            const fieldsText = emptyFields
                .map(field => field.replace(/([A-Z])/g, ' $1').toLowerCase())
                .join(', ');
            showError(`Please fill in the following fields: ${fieldsText}`);
            formElements[emptyFields[0]].focus();
            return;
        }

        console.log("Collected form data:", formData);

        // Show loading state
        showLoading();
        
        try {
            const response = await fetch(WEBHOOK_URL, {
                method: "POST",
                headers: { 
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify(formData),
                redirect: "manual",
                credentials: 'omit'
            });

            let jsonData;
            try {
                // Try to parse response as text first
                const responseText = await response.text();
                console.log('Raw response:', responseText);
                
                // Then parse as JSON
                try {
                    jsonData = JSON.parse(responseText);
                } catch (parseError) {
                    console.error('JSON Parse Error:', parseError);
                    throw new Error('Server returned invalid JSON response');
                }
            } catch (error) {
                console.error('Response Processing Error:', error);
                throw new Error('Error processing server response');
            }

            if (!jsonData) {
                throw new Error('Server returned an empty response');
            }

            console.log("✅ Received data:", jsonData);

            // Store the raw data for PDF generation
            window.lastAnalysisData = jsonData.raw_data;
            
            // Normalize the response data
            const normalizedData = normalizeResponse(jsonData);
            console.log('✅ Normalized data:', normalizedData);
            
            // Update UI
            showSuccess();
            if (results) {
                results.classList.remove('hidden');
                results.style.display = 'block';
                results.style.visibility = 'visible';
                results.style.opacity = '1';
            }
            
            // Enable export button
            const exportButton = document.getElementById('exportPdf');
            if (exportButton) {
                exportButton.disabled = false;
            }
            
            // Handle the response
            handleResponse(normalizedData);

        } catch (error) {
            console.error("Error sending to webhook:", error);
            
            // Handle specific error cases
            if (error.message.includes('still being processed')) {
                const retryCount = window.retryCount || 0;
                window.retryCount = retryCount + 1;
                
                if (retryCount >= 3) {
                    window.retryCount = 0;
                    showError('Analysis is taking longer than expected. Please try again later.');
                    return;
                }
                
                showError(`Analysis in progress... Retrying in 5 seconds (Attempt ${retryCount + 1}/3)`);
                
                // Collect form data once
                const formData = {};
                try {
                    ['university', 'major', 'graduationYear', 'targetCareer', 'language'].forEach(field => {
                        const element = document.getElementById(field);
                        if (!element) throw new Error(`Missing form field: ${field}`);
                        formData[field] = element.value;
                    });
                } catch (formError) {
                    console.error('Form data collection error:', formError);
                    showError('Unable to retry: Form data is incomplete');
                    return;
                }
                
                // Set up retry
                window.retryTimeout = setTimeout(() => {
                    const retryRequest = async () => {
                        console.log('Retrying analysis...', formData);
                        showLoading();
                        
                        try {
                            const response = await fetch(WEBHOOK_URL, {
                                method: "POST",
                                headers: { 
                                    "Content-Type": "application/json",
                                    "Accept": "application/json"
                                },
                                body: JSON.stringify(formData)
                            });
                            
                            if (!response.ok) {
                                throw new Error(`Server responded with ${response.status}`);
                            }
                            
                            const responseText = await response.text();
                            let jsonData;
                            try {
                                jsonData = JSON.parse(responseText);
                            } catch (parseError) {
                                console.error('JSON parse error:', parseError);
                                throw new Error('Invalid response format');
                            }
                            
                            const normalizedData = normalizeResponse(jsonData);
                            window.retryCount = 0; // Reset counter on success
                            showSuccess();
                            hideError();
                            handleResponse(normalizedData);
                            
                        } catch (retryError) {
                            console.error('Retry attempt failed:', retryError);
                            // If it's still processing, the normalizeResponse function will throw
                            // and the original error handler will handle it (recursive retry)
                            showError(retryError.message);
                        } finally {
                            hideLoading();
                        }
                    };
                    
                    retryRequest().catch(error => {
                        console.error('Unhandled retry error:', error);
                        showError('Failed to complete analysis. Please try again.');
                    });
                }, 5000);
            } else {
                window.retryCount = 0; // Reset counter for non-retry errors
                showError(error.message || 'An error occurred while analyzing your data');
            }
        } finally {
            hideLoading();
        }
    });

    tryAgainButton?.addEventListener('click', resetUI);
    exportButton?.addEventListener('click', exportToPDF);
    dismissErrorButton?.addEventListener('click', hideError);
    
    console.log('Initialization complete - Event listeners attached');

    // Initialize Insights chart
    initializeInsightsChart();
});

// Function to update insights chart with data
function updateInsightsChart(data) {
    const chartCanvas = document.getElementById('insightsChart');
    if (!chartCanvas) {
        console.error('Insights chart canvas not found');
        return;
    }

    try {
        // Destroy existing chart if it exists
        const existingChart = Chart.getChart('insightsChart');
        if (existingChart) {
            existingChart.destroy();
        }

        // Calculate scores
        const technicalSkills = data.market_skills?.filter(s => s.category === 'Technical') || [];
        const softSkills = data.market_skills?.filter(s => s.category === 'Soft') || [];
        
        const technicalScore = technicalSkills.reduce((acc, s) => acc + (s.importance_level || 0), 0) / Math.max(technicalSkills.length, 1);
        const softScore = softSkills.reduce((acc, s) => acc + (s.importance_level || 0), 0) / Math.max(softSkills.length, 1);
        const readinessScore = parseInt(data.insights?.overall_alignment_score) || 0;

        // Create new chart
        const ctx = chartCanvas.getContext('2d');
        new Chart(ctx, {
            type: 'bar',
            data: {
                labels: ['Technical Skills', 'Soft Skills', 'Market Readiness'],
                datasets: [{
                    label: 'Score',
                    data: [
                        Math.round(technicalScore * 10),
                        Math.round(softScore * 10),
                        readinessScore
                    ],
                    backgroundColor: ['#4F46E5', '#06B6D4', '#10B981'],
                    borderRadius: 8,
                    maxBarThickness: 50
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: false
                    },
                    title: {
                        display: true,
                        text: 'Skills Assessment Overview',
                        color: '#333',
                        font: {
                            size: 16,
                            weight: 'bold'
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        ticks: {
                            callback: value => `${value}%`,
                            color: '#666'
                        },
                        grid: {
                            color: '#eee'
                        }
                    },
                    x: {
                        ticks: {
                            color: '#666'
                        },
                        grid: {
                            display: false
                        }
                    }
                }
            }
        });
        
        console.log('✅ Insights chart updated successfully');
    } catch (error) {
        console.error('Error updating insights chart:', error);
    }
}

// Initialize Insights Chart
function initializeInsightsChart() {
    console.log("✅ Insights Fix Initialized");

    const insightsSection = document.getElementById("insights");
    const insightsChart = document.getElementById("insightsChart");

    if (!insightsSection) {
        console.warn("⚠️ No #insights section found in DOM");
        return;
    }

    // Add canvas if missing
    if (!insightsChart) {
        const canvas = document.createElement("canvas");
        canvas.id = "insightsChart";
        canvas.width = 400;
        canvas.height = 200;
        const chartContainer = document.createElement("div");
        chartContainer.className = "chart-container";
        chartContainer.appendChild(canvas);
        insightsSection.prepend(chartContainer);
        console.log("🟢 Added missing insightsChart canvas");
    }

    // Create default chart if no API data
    try {
        const chartCanvas = document.getElementById("insightsChart");
        if (!chartCanvas) {
            console.error("Canvas element not found");
            return;
        }
        
        const existingChart = Chart.getChart("insightsChart");
        if (existingChart) {
            existingChart.destroy();
        }
        const ctx = chartCanvas.getContext("2d");
        new Chart(ctx, {
            type: "bar",
            data: {
                labels: ["Technical", "Soft", "Market Readiness"],
                datasets: [{
                    label: "Alignment Level",
                    data: [75, 70, 80],
                    backgroundColor: ["#4F46E5", "#06B6D4", "#10B981"],
                    borderRadius: 6,
                    maxBarThickness: 40
                }]
            },
            options: {
                plugins: { legend: { display: false } },
                scales: { 
                    y: { 
                        beginAtZero: true,
                        max: 100,
                        ticks: {
                            callback: value => `${value}%`
                        }
                    } 
                }
            }
        });
        console.log("📊 Insights Chart Rendered Successfully");
    } catch (error) {
        console.error("❌ Error rendering insights chart:", error);
    }
}

// Show loading state
const showLoading = () => {
    const submitBtn = document.getElementById('submitButton');
    const results = document.getElementById('results');
    const loadingSpinner = document.getElementById('loadingSpinner');
    
    console.log('Setting loading state...', { submitBtn, results, loadingSpinner });
    
    if (!submitBtn) {
        console.error('Submit button not found!');
        return;
    }
    
    // Update button state
    submitBtn.classList.add('loading');
    submitBtn.disabled = true;

    const buttonText = submitBtn.querySelector('.button-text');
    const loadingText = submitBtn.querySelector('.loading-text');
    
    if (buttonText) buttonText.classList.add('hidden');
    if (loadingText) loadingText.classList.remove('hidden');
    
    // Show loading spinner and overlay if exists
    if (loadingSpinner) {
        loadingSpinner.classList.remove('hidden');
        
        // Add loading overlay
        const overlay = document.createElement('div');
        overlay.id = 'loadingOverlay';
        overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(255, 255, 255, 0.8);
            z-index: 9999;
            display: flex;
            justify-content: center;
            align-items: center;
        `;
        document.body.appendChild(overlay);
        overlay.appendChild(loadingSpinner);
    }
    
    // Disable form inputs during loading
    const form = document.getElementById('analysisForm');
    if (form) {
        Array.from(form.elements).forEach(element => {
            if (element !== submitBtn) {  // Don't disable submit twice
                element.disabled = true;
            }
        });
    }
};

// Hide loading state
const hideLoading = () => {
    const submitBtn = document.getElementById('submitButton');
    const loadingSpinner = document.getElementById('loadingSpinner');
    
    console.log('Removing loading state...', { submitBtn, loadingSpinner });
    
    if (!submitBtn) {
        console.error('Submit button not found!');
        return;
    }

    // Update button state
    submitBtn.classList.remove('loading');
    submitBtn.disabled = false;

    const buttonText = submitBtn.querySelector('.button-text');
    const loadingText = submitBtn.querySelector('.loading-text');
    
    if (buttonText) buttonText.classList.remove('hidden');
    if (loadingText) loadingText.classList.add('hidden');
    
    // Hide loading spinner if exists
    if (loadingSpinner) {
        loadingSpinner.classList.add('hidden');
    }
    
    // Re-enable form inputs
    const form = document.getElementById('analysisForm');
    if (form) {
        Array.from(form.elements).forEach(element => {
            if (element !== submitBtn) {  // Don't enable submit button twice
                element.disabled = false;
            }
        });
    }
    
    // Remove loading overlay if exists
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) {
        // Move spinner back to original container if exists
        const spinnerContainer = document.getElementById('loadingSpinnerContainer');
        if (spinnerContainer && loadingSpinner) {
            spinnerContainer.appendChild(loadingSpinner);
        }
        overlay.remove();
    }
};

// Show success message
const showSuccess = () => {
    const successDiv = document.createElement('div');
    successDiv.id = 'successMessage';
    successDiv.style.backgroundColor = '#4CAF50';
    successDiv.style.color = 'white';
    successDiv.style.padding = '1rem';
    successDiv.style.borderRadius = '8px';
    successDiv.style.marginBottom = '2rem';
    successDiv.style.textAlign = 'center';
    successDiv.style.animation = 'fadeIn 0.5s ease';
    successDiv.style.fontWeight = '500';
    successDiv.style.fontSize = '1.1rem';
    successDiv.innerHTML = '✅ Analysis Completed Successfully!';
    
    const results = document.getElementById('results');
    results.insertBefore(successDiv, results.firstChild);
    
    // Success message fades out but results stay
    setTimeout(() => {
        if (successDiv.parentNode) {
            successDiv.style.animation = 'fadeOut 0.5s ease';
            setTimeout(() => {
                if (successDiv.parentNode) {
                    successDiv.remove();
                    console.log('✅ Success message removed, results persist');
                }
            }, 500);
        }
    }, 5000);
};

// Show error message
function showError(message = 'An error occurred. Please try again.') {
    console.log('Checking errorMessage element:', errorMessage);
    if (!errorMessage) {
        console.error('Error message element not found!');
        return;
    }
    
    // Format the error message
    let formattedMessage = message;
    if (message.includes('fetch')) {
        formattedMessage = 'Unable to connect to the server. Please check your internet connection and try again.';
    } else if (message.includes('JSON')) {
        formattedMessage = 'Server returned an invalid response. Please try again later.';
    } else if (message.toLowerCase().includes('timeout')) {
        formattedMessage = 'Request timed out. Please try again.';
    }

    const messageP = errorMessage.querySelector('p');
    if (messageP) {
        messageP.textContent = formattedMessage;
    }
    errorMessage.classList.remove('hidden');
    
    // Scroll to error message
    errorMessage.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Hide error message
function hideError() {
    console.log('Checking errorMessage element:', errorMessage);
    if (!errorMessage) {
        console.error('Error message element not found!');
        return;
    }
    errorMessage.classList.add('hidden');
}

// Reset form and UI
function resetUI() {
    console.log('Checking elements for resetUI:', { form, results, loadingSpinner });
    
    // Clear any pending retries
    if (window.retryTimeout) {
        clearTimeout(window.retryTimeout);
        window.retryTimeout = null;
    }
    window.retryCount = 0;
    
    // Hide loading spinner if exists
    if (loadingSpinner) {
        loadingSpinner.classList.add('hidden');
    }
    
    // Reset submit button state
    const submitBtn = document.getElementById('submitButton');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.classList.remove('loading');
    }
    
    // Hide error message
    hideError();
}

// Helper function to create bullet list
const createBulletList = (items) => {
    if (!Array.isArray(items) || !items.length) return '';
    return items.map(item => `• ${item}`).join('\n');
};

// Helper function to create tags
const createTags = (items) => {
    if (!Array.isArray(items) || !items.length) return '';
    return items.map(item => `<span class="tag">${item}</span>`).join(' ');
};

// Helper function to create and populate tables
function createTable(data, columns) {
    const table = document.createElement('table');
    
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    columns.forEach(column => {
        const th = document.createElement('th');
        th.textContent = column.label;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    data.forEach(row => {
        const tr = document.createElement('tr');
        columns.forEach(column => {
            const td = document.createElement('td');
            if (column.transform) {
                td.innerHTML = column.transform(row);
            } else {
                td.textContent = row[column.key] || '';
            }
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    return table;
}

// Helper function to create cards
function createCard(data) {
    const card = document.createElement('div');
    card.className = 'card';
    
    Object.entries(data).forEach(([key, value]) => {
        const p = document.createElement('p');
        if (key === 'Summary') {
            p.innerHTML = `<strong>📝 ${key}:</strong> ${value}`;
        } else if (key.includes('Score') || key.includes('Level')) {
            p.innerHTML = `<strong>📈 ${key}:</strong> ${value}`;
        } else if (key.includes('Week')) {
            p.innerHTML = `<strong>📅 ${key}:</strong> ${value}`;
        } else if (key.includes('Outcomes')) {
            p.innerHTML = `<strong>🎯 ${key}:</strong> ${value}`;
        } else if (key.includes('Strengths')) {
            p.innerHTML = `<strong>💪 ${key}:</strong> ${value}`;
        } else if (key.includes('Focus')) {
            p.innerHTML = `<strong>🎯 ${key}:</strong> ${value}`;
        } else {
            p.innerHTML = `<strong>${key}:</strong> ${value}`;
        }
        card.appendChild(p);
    });

    return card;
}

// Function to render recommended courses
function renderRecommendedCourses(courses) {
    console.log('Rendering recommended courses:', courses);
    
    const coursesContainer = document.querySelector('#recommendedCourses .courses-container');
    if (!coursesContainer) {
        console.warn('Courses container not found');
        return;
    }

    coursesContainer.innerHTML = '';

    if (!courses || courses.length === 0) {
        coursesContainer.innerHTML = '<p class="no-courses">No recommended courses available</p>';
        return;
    }

    // Flatten courses from all skills
    const allCourses = [];
    courses.forEach(skillCourses => {
        if (skillCourses.courses && Array.isArray(skillCourses.courses)) {
            skillCourses.courses.forEach(course => {
                allCourses.push({
                    ...course,
                    skill: skillCourses.skill
                });
            });
        }
    });

    // Take top 6 courses
    const topCourses = allCourses.slice(0, 6);

    topCourses.forEach(course => {
        const courseCard = document.createElement('div');
        courseCard.className = 'course-card';
        
        const platform = (course.platform || '').toLowerCase();
        const platformClass = `platform-${platform}`;
        
        courseCard.innerHTML = `
            <div class="course-header">
                <span class="platform-badge ${platformClass}">
                    ${escapeHtml(course.platform || 'Online')}
                </span>
                ${course.is_free ? '<span class="free-badge">FREE</span>' : ''}
            </div>
            
            ${course.skill ? `<span class="course-skill-tag">🎯 ${escapeHtml(course.skill)}</span>` : ''}
            
            <h4 class="course-title">${escapeHtml(course.title || 'Course Title')}</h4>
            
            <p class="course-description">${escapeHtml(course.description || 'No description available')}</p>
            
            <a href="${escapeHtml(course.url || '#')}" 
               target="_blank" 
               rel="noopener noreferrer"
               class="course-link">
                View Course
            </a>
        `;
        
        coursesContainer.appendChild(courseCard);
    });
    
    console.log(`✅ Rendered ${topCourses.length} courses`);
}

async function exportToPDF() {
  console.log('🚀 Starting PDF export process');
  
  const btn = document.querySelector('.export-pdf-btn') || 
              document.getElementById('export-pdf-btn') ||
              event?.target;
  
  try {
   
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ جاري التحضير...';
    }
    
   
    const errorDiv = document.getElementById('errorMessage');
    if (errorDiv) {
      errorDiv.classList.add('hidden');
    }
    
   
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    console.log('📦 Collecting page data...');
    
    
    const dataToSend = {
      html: document.body.innerHTML,
      title: 'JISR Gap Analysis Report',
      timestamp: new Date().toISOString()
    };
    
    console.log('📤 Sending PDF generation request');
    
    if (btn) btn.textContent = '⏳ جاري الإرسال...';
    
    // إرسال الطلب
    const response = await fetch('http://localhost:5678/webhook/jisr-gap-analysis', {
      method: 'POST',
      mode: 'cors',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(dataToSend)
    });
    
    console.log('📥 Response status:', response.status);
    
    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`);
    }
    
    if (btn) btn.textContent = '⏳ جاري التنزيل...';
    
    // تنزيل الملف
    const blob = await response.blob();
    console.log('📦 Blob size:', blob.size, 'bytes');
    
    if (blob.size === 0) {
      throw new Error('Received empty file');
    }
    
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jisr-report-${Date.now()}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    
    console.log('✅ PDF downloaded successfully!');
    
    // تحديث الزر
    if (btn) {
      btn.textContent = '✅ تم التنزيل!';
      setTimeout(() => {
        btn.textContent = 'Export to PDF';
        btn.disabled = false;
      }, 2000);
    }
    
  } catch (error) {
    console.error('❌ PDF generation failed:', error);
    
    // عرض رسالة الخطأ
    const errorDiv = document.getElementById('errorMessage');
    if (errorDiv) {
      errorDiv.textContent = `Error: ${error.message}`;
      errorDiv.classList.remove('hidden');
    } else {
      alert(`فشل التصدير: ${error.message}`);
    }
    
    // إعادة تفعيل الزر
    if (btn) {
      btn.textContent = '❌ فشل';
      setTimeout(() => {
        btn.textContent = 'Export to PDF';
        btn.disabled = false;
      }, 2000);
    }
  }
}

// Response handler function
// Helper function to render responses
function handleResponse(data) {
    console.log('Handling response:', data);
    const results = document.getElementById('results');
    
    try {
        console.log('📊 Rendering analysis results...');
        
        // Extract and format scores
        const insights = data.insights || {};
        const alignmentScore = insights.overall_alignment_score || '75%';
        const readinessLevel = insights.market_readiness_level || 'Intermediate';
        
        // Update section titles with icons (with existence checks)
        const sections = {
            marketSkills: document.querySelector('#marketSkills h3'),
            gapAnalysis: document.querySelector('#gapAnalysis h3'),
            insights: document.querySelector('#insights h3'),
            upskillingPlan: document.querySelector('#upskillingPlan h3')
        };

        if (sections.marketSkills) sections.marketSkills.innerHTML = '📊 Market Skills';
        if (sections.gapAnalysis) sections.gapAnalysis.innerHTML = '⚙️ Gap Analysis';
        if (sections.insights) sections.insights.innerHTML = '💡 Insights';
        if (sections.upskillingPlan) sections.upskillingPlan.innerHTML = '🎯 Upskilling Plan';

        // Create overview card
        const overviewCard = createCard({
            'Overall Alignment Score': `${alignmentScore}%`,
            'Market Readiness Level': readinessLevel
        });
        overviewCard.classList.add('overview-card');

        // Create insights content
        const insightsContent = {
            'Summary': insights.summary || 'Analysis completed successfully.',
            'Key Strengths': createBulletList(insights.top_3_strengths || []),
            'Critical Gaps': createBulletList(insights.top_3_critical_gaps || []),
            'Focus Areas': createBulletList(insights.recommended_focus_areas || [])
        };

        // Define column configurations for skills table
        const marketColumns = [
            { 
                label: 'Skill', 
                key: 'skill_name',
                transform: (row) => escapeHtml(row.skill_name)
            },
            { 
                label: 'Demand', 
                key: 'market_demand',
                transform: (row) => `<span class="demand-badge ${row.market_demand.toLowerCase()}">${escapeHtml(row.market_demand)}</span>`
            },
            { 
                label: 'Importance', 
                key: 'importance_level',
                transform: (row) => `<div class="importance-bar">
                    <div class="bar" style="width: ${Math.min(100, row.importance_level * 10)}%"></div>
                    <span>${row.importance_level}/10</span>
                </div>`
            },
            { 
                label: 'Category', 
                key: 'category',
                transform: (row) => `<span class="category-tag">${escapeHtml(row.category)}</span>`
            }
        ];

        // Define column configurations for gap analysis
        const gapColumns = [
            { 
                label: 'Skill', 
                key: 'skill_name',
                transform: (row) => escapeHtml(row.skill_name)
            },
            { 
                label: 'Gap Severity', 
                key: 'gap_severity',
                transform: (row) => `<span class="severity-badge ${row.gap_severity.toLowerCase()}">${escapeHtml(row.gap_severity)}</span>`
            },
            { 
                label: 'Coverage', 
                key: 'academic_coverage_percent',
                transform: (row) => `<div class="coverage-bar">
                    <div class="bar" style="width: ${row.academic_coverage_percent}%"></div>
                    <span>${row.academic_coverage_percent}%</span>
                </div>`
            },
            { 
                label: 'Action Items', 
                key: 'gap_explanation',
                transform: (row) => escapeHtml(row.gap_explanation)
            }
        ];

        // Populate Market Skills Section
        const marketSkillsContainer = document.querySelector('#marketSkills .table-container');
        if (marketSkillsContainer) {
            marketSkillsContainer.innerHTML = '';
            if (data.market_skills?.length) {
                const marketSkillsTable = createTable(data.market_skills, marketColumns);
                marketSkillsContainer.appendChild(marketSkillsTable);
            } else {
                marketSkillsContainer.innerHTML = '<p class="no-data">No market skills data available</p>';
            }
        } else {
            console.warn('Market skills container not found');
        }

        // Populate Gap Analysis Section
        const gapAnalysisContainer = document.querySelector('#gapAnalysis .table-container');
        if (gapAnalysisContainer) {
            gapAnalysisContainer.innerHTML = '';
            if (data.gap_analysis?.length) {
                const gapAnalysisTable = createTable(data.gap_analysis, gapColumns);
                gapAnalysisContainer.appendChild(gapAnalysisTable);
            } else {
                gapAnalysisContainer.innerHTML = '<p class="no-data">No gap analysis data available</p>';
            }
        } else {
            console.warn('Gap analysis container not found');
        }

        // Populate Insights Section
        try {
            const alignmentScoreElement = document.getElementById('alignmentScore');
            const readinessLevelElement = document.getElementById('readinessLevel');
            const summaryContainer = document.getElementById('insightsSummary');
            
            // Update scores
            if (alignmentScoreElement) {
                alignmentScoreElement.textContent = `${alignmentScore}%`;
            }
            
            if (readinessLevelElement) {
                readinessLevelElement.textContent = readinessLevel;
            }
            
            // Update summary content
            if (summaryContainer) {
                summaryContainer.innerHTML = `
                    <h4>Key Insights</h4>
                    <div class="insights-list">
                        <div class="insight-item">
                            <h5>💪 Strengths</h5>
                            <ul>
                                ${(insights.top_3_strengths || []).map(s => `<li>${s}</li>`).join('')}
                            </ul>
                        </div>
                        <div class="insight-item">
                            <h5>🎯 Areas to Improve</h5>
                            <ul>
                                ${(insights.top_3_critical_gaps || []).map(g => `<li>${g}</li>`).join('')}
                            </ul>
                        </div>
                        <div class="insight-item">
                            <h5>📈 Recommendations</h5>
                            <ul>
                                ${(insights.recommended_focus_areas || []).map(r => `<li>${r}</li>`).join('')}
                            </ul>
                        </div>
                    </div>
                `;
            }
            
            // Update chart
            updateInsightsChart(data);
            
        } catch (error) {
            console.error('Error updating insights:', error);
        }

        // Update chart with actual values
        try {
            let chart = Chart.getChart("insightsChart");
            
            // If chart doesn't exist, create it
            if (!chart) {
                const canvas = document.createElement('canvas');
                canvas.id = 'insightsChart';
                const chartContainer = document.querySelector('#insights .chart-container');
                if (chartContainer) {
                    chartContainer.innerHTML = '';
                    chartContainer.appendChild(canvas);
                    const ctx = canvas.getContext('2d');
                    chart = new Chart(ctx, {
                        type: "bar",
                        data: {
                            labels: ["Technical", "Soft", "Market Readiness"],
                            datasets: [{
                                label: "Alignment Level",
                                data: [0, 0, 0],
                                backgroundColor: ["#4F46E5", "#06B6D4", "#10B981"],
                                borderRadius: 6,
                                maxBarThickness: 40
                            }]
                        },
                        options: {
                            plugins: { legend: { display: false } },
                            scales: { 
                                y: { 
                                    beginAtZero: true,
                                    max: 100,
                                    ticks: {
                                        callback: value => `${value}%`
                                    }
                                } 
                            }
                        }
                    });
                }
            }

            if (chart) {
                const technicalSkills = data.market_skills?.filter(s => s.category === 'Technical') || [];
                const softSkills = data.market_skills?.filter(s => s.category === 'Soft') || [];
                
                const technicalScore = technicalSkills.reduce((acc, s) => acc + (s.importance_level || 0), 0) / Math.max(technicalSkills.length, 1);
                const softScore = softSkills.reduce((acc, s) => acc + (s.importance_level || 0), 0) / Math.max(softSkills.length, 1);
                const readinessScore = parseInt(alignmentScore) || 0;
                
                chart.data.datasets[0].data = [
                    Math.round(technicalScore * 10),
                    Math.round(softScore * 10),
                    Math.round(readinessScore)
                ];
                chart.update();
                console.log('📊 Chart updated with scores:', {
                    technical: Math.round(technicalScore * 10),
                    soft: Math.round(softScore * 10),
                    readiness: Math.round(readinessScore)
                });
            }
        } catch (error) {
            console.error('Error updating chart:', error);
        }

        // Render recommended courses if available
        if (data.recommended_courses && Array.isArray(data.recommended_courses)) {
            console.log('Found recommended courses:', data.recommended_courses);
            renderRecommendedCourses(data.recommended_courses);
        } else {
            console.log('No recommended courses found in data');
        }

        // Populate Recommended Courses Section
        if (data.recommended_courses) {
            renderRecommendedCourses(data.recommended_courses);
        }

        // Populate Upskilling Plan Section
        const weeksRow = document.querySelector('#upskillingPlan .weeks-row');
        if (weeksRow) {
            const plan = data.upskilling_plan || [];
            renderUpskillingPlan(plan);
        } else {
            console.warn('Upskilling plan container not found');
        }

        // Show success message and meta details
        document.getElementById('metaDetails').innerHTML = `
            ${data.meta?.ai_model ? `AI Model: ${data.meta.ai_model} | ` : ''}
            Confidence: ${data.meta?.confidence_score ? `${Math.round(data.meta.confidence_score * 100)}%` : 'N/A'} | 
            Generated: ${data.meta?.analysis_timestamp ? new Date(data.meta.analysis_timestamp).toLocaleString() : new Date().toLocaleString()}
        `;

        results.scrollIntoView({ behavior: 'smooth' });

        // Function to render upskilling plan
        function renderUpskillingPlan(plan) {
            const weeksRow = document.querySelector('#upskillingPlan .weeks-row');
            if (!weeksRow) {
                console.error('Weeks row container not found');
                return;
            }

            weeksRow.innerHTML = '';

            plan.forEach(week => {
                const weekCard = document.createElement('div');
                weekCard.className = 'week-card';
                weekCard.innerHTML = `
                    <h4>Week ${week.week_number}</h4>
                    <div class="week-content">
                        <p><strong>🎯 Focus Skills:</strong></p>
                        <div class="tags-container">${createTags(week.focus_skills)}</div>
                        
                        <p><strong>📝 Daily Activities:</strong></p>
                        <ul>
                            ${week.daily_activities.map(activity => `<li>${activity}</li>`).join('')}
                        </ul>
                        
                        <p><strong>📚 Resources:</strong></p>
                        <div class="tags-container">${createTags(week.learning_resources)}</div>
                        
                        <p><strong>⏰ Time Commitment:</strong> ${week.time_commitment_hours}h/week</p>
                        
                        <p><strong>🎯 Expected Outcome:</strong></p>
                        <p class="outcome">${week.expected_outcome}</p>
                    </div>
                `;
                weeksRow.appendChild(weekCard);
            });
        }

    } catch (error) {
        console.error('Error displaying results:', error);
        showError('Error displaying results. Please try again.');
    }
}

// Helper function to normalize response data
function normalizeResponse(raw) {
    let result;
    try {
        // Deep clone the response to avoid mutations
        result = JSON.parse(JSON.stringify(raw || {}));
        
        // Check if data is nested in raw_data
        if (result.raw_data) {
            console.log('Found nested data structure, extracting raw_data');
            result = result.raw_data;
        }

        // Check response status
        if (result.status === 'processing' || 
            ((result.university || result.major) && !result.market_skills && !result.gap_analysis)) {
            console.log('Processing initial form submission or analysis in progress...');
            throw new Error('INCOMPLETE_ANALYSIS');
        }

        // Handle workflow error gracefully
        if (result.message?.includes('Error in workflow')) {
            console.warn('Workflow error detected, checking if partial results available');
            if (!result.market_skills && !result.gap_analysis) {
                throw new Error('INCOMPLETE_ANALYSIS');
            }
        }
    } catch (error) {
        console.error('Error processing response:', error);
        if (error.message === 'INCOMPLETE_ANALYSIS') {
            throw new Error('The analysis is still being processed. Please try again in a few moments.');
        }
        result = {};
    }

    // ensure arrays and objects exist with safe defaults
    result.market_skills = Array.isArray(result.market_skills) ? result.market_skills : [];
    result.gap_analysis = Array.isArray(result.gap_analysis) ? result.gap_analysis : [];
    result.upskilling_plan = Array.isArray(result.upskilling_plan) ? result.upskilling_plan : [];
    result.recommended_courses = Array.isArray(result.recommended_courses) ? result.recommended_courses : [];
    result.insights = result.insights || {};
    result.meta = result.meta || {};

    // normalize skill entries to expected keys with safe defaults
    result.market_skills = result.market_skills.map((s = {}, i) => ({
        skill_name: s?.skill_name || s?.skill || s?.name || `Skill ${i+1}`,
        importance_level: typeof s?.importance_level === 'number' ? s.importance_level : 
                        typeof s?.importance === 'number' ? s.importance : 5,
        market_demand: ['High', 'Medium', 'Low'].includes(s?.market_demand) ? s.market_demand :
                      ['High', 'Medium', 'Low'].includes(s?.demand) ? s.demand : 'Medium',
        category: ['Technical', 'Soft'].includes(s?.category) ? s.category :
                 ['Technical', 'Soft'].includes(s?.type) ? s.type : 'Technical'
    }));

    // normalize gap entries with safe defaults
    result.gap_analysis = result.gap_analysis.map((g = {}, i) => {
        const coverage = typeof g?.academic_coverage_percent === 'number' ? g.academic_coverage_percent :
                        typeof g?.academic_coverage === 'number' ? g.academic_coverage : 50;
        
        return {
            skill_name: g?.skill_name || g?.skill || `Skill ${i+1}`,
            academic_coverage_percent: Math.max(0, Math.min(100, coverage)), // Ensure between 0-100
            gap_severity: ['High', 'Medium', 'Low'].includes(g?.gap_severity) ? g.gap_severity :
                         ['High', 'Medium', 'Low'].includes(g?.severity) ? g.severity : 'Medium',
            gap_explanation: g?.gap_explanation || g?.explanation || 'Not specified'
        };
    });

    // ensure upskilling_plan has 4 weeks with safe defaults
    const defaultWeeks = Array(4).fill(null).map((_, w) => ({
        week_number: w + 1,
        focus_skills: result.market_skills.slice(w*2, w*2+2).map(x => x.skill_name || 'General Skill').slice(0,2),
        daily_activities: ['Self-study', 'Practice', 'Project work'],
        learning_resources: ['Coursera', 'Online Documentation', 'Practice Projects'],
        expected_outcome: 'Improve skills and understanding',
        time_commitment_hours: 10
    }));

    // Normalize and validate each week
    result.upskilling_plan = defaultWeeks.map((defaultWeek, w) => {
        const existingWeek = result.upskilling_plan[w] || {};
        return {
            week_number: typeof existingWeek.week_number === 'number' ? existingWeek.week_number : defaultWeek.week_number,
            focus_skills: Array.isArray(existingWeek.focus_skills) ? existingWeek.focus_skills.slice(0,2) :
                         typeof existingWeek.focus_skills === 'string' ? [existingWeek.focus_skills] :
                         defaultWeek.focus_skills,
            daily_activities: Array.isArray(existingWeek.daily_activities) ? existingWeek.daily_activities.slice(0,3) :
                            typeof existingWeek.daily_activities === 'string' ? [existingWeek.daily_activities] :
                            defaultWeek.daily_activities,
            learning_resources: Array.isArray(existingWeek.learning_resources) ? existingWeek.learning_resources :
                              typeof existingWeek.learning_resources === 'string' ? [existingWeek.learning_resources] :
                              defaultWeek.learning_resources,
            expected_outcome: existingWeek.expected_outcome || defaultWeek.expected_outcome,
            time_commitment_hours: typeof existingWeek.time_commitment_hours === 'number' ? 
                                 Math.max(1, Math.min(40, existingWeek.time_commitment_hours)) : // Ensure between 1-40 hours
                                 defaultWeek.time_commitment_hours
        };
    });

    // Normalize and compute insights with safe defaults
    const computeAlignmentScore = () => {
        if (result.gap_analysis.length === 0) return 50;
        const sum = result.gap_analysis.reduce((acc, gap) => {
            const coverage = typeof gap?.academic_coverage_percent === 'number' ? 
                           Math.max(0, Math.min(100, gap.academic_coverage_percent)) : 50;
            return acc + coverage;
        }, 0);
        return Math.round(sum / result.gap_analysis.length);
    };

    const alignmentScore = typeof result.insights?.overall_alignment_score === 'number' ? 
                          Math.max(0, Math.min(100, result.insights.overall_alignment_score)) :
                          computeAlignmentScore();

    result.insights = {
        overall_alignment_score: alignmentScore,
        market_readiness_level: alignmentScore <= 20 ? 'Not Ready' :
                               alignmentScore <= 40 ? 'Beginner' :
                               alignmentScore <= 60 ? 'Intermediate' :
                               alignmentScore <= 80 ? 'Advanced' : 
                               'Market Ready',
        summary: result.insights?.summary || 'Analysis completed successfully',
        top_3_strengths: Array.isArray(result.insights?.top_3_strengths) ? 
                        result.insights.top_3_strengths.slice(0,3) :
                        ['Core Skills', 'Learning Ability', 'Technical Foundation'],
        top_3_critical_gaps: Array.isArray(result.insights?.top_3_critical_gaps) ?
                            result.insights.top_3_critical_gaps.slice(0,3) :
                            ['Advanced Skills', 'Practical Experience', 'Industry Knowledge'],
        recommended_focus_areas: Array.isArray(result.insights?.recommended_focus_areas) ?
                               result.insights.recommended_focus_areas.slice(0,3) :
                               ['Practice Projects', 'Industry Certifications', 'Networking']
    };

    // Ensure complete meta information
    result.meta = {
        analysis_timestamp: new Date().toISOString(),
        confidence_score: typeof result.meta?.confidence_score === 'number' ? 
                         Math.max(0, Math.min(1, result.meta.confidence_score)) : 0.8,
        ai_model: result.meta?.ai_model || 'Jisr Analysis Model',
        version: result.meta?.version || '1.0'
    };

    return result;
}

// Helper function to get user-friendly error messages
function getErrorMessage(error) {
    const errorMap = {
        'NO_INTERNET': 'No internet connection. Please check your connection and try again.',
        'SERVER_ERROR_404': 'Service not found. Please check if the server is running.',
        'SERVER_ERROR_429': 'Too many requests. Please try again in a minute.',
        'SERVER_ERROR_500': 'Server error occurred. Please try again.',
        'SERVER_ERROR_503': 'Service temporarily unavailable. Please try again later.',
        'TIMEOUT': 'Request timed out. Please try again.',
        'WORKFLOW_ERROR': 'Analysis service is currently unavailable. Please try again shortly.',
        'EMPTY_RESPONSE': 'No data received from server. Please try again.',
        'INVALID_JSON': 'Error processing received data. Please try again.',
        'DEFAULT': 'An unexpected error occurred. Please try again.'
    };

    let errorKey = error?.message || 'DEFAULT';
    if (error?.name === 'AbortError') {
        errorKey = 'TIMEOUT';
    }

    return errorMap[errorKey] || errorMap.DEFAULT;
}

// Main submit handler
async function handleSubmit(event) {
    event.preventDefault();
    console.log('🟢 Form submission intercepted');
    hideError();

    try {
        const results = document.getElementById('results');
        if (!results) {
            throw new Error('Error loading page. Please refresh the page and try again.');
        }
        
        // Reset and initialize results container
        results.classList.add('hidden');
        initializeResultsContainer(results);

        // Process form
        showLoading();
        await processForm();
        
    } catch (error) {
        console.error('Error:', error);
        showError(error.message || 'حدث خطأ أثناء تحليل البيانات');
    } finally {
        hideLoading();
    }
}

// Initialize results container
function initializeResultsContainer(results) {
    results.innerHTML = `
        <div id="marketSkills" class="result-section">
            <h3>📊 Required Skills</h3>
            <div class="table-container"></div>
        </div>
        <div id="gapAnalysis" class="result-section">
            <h3>⚙️ Gap Analysis</h3>
            <div class="table-container"></div>
        </div>
        <div id="insights" class="result-section">
            <h3>💡 Analysis and Insights</h3>
            <div class="cards-container"></div>
        </div>
        <div id="upskillingPlan" class="result-section">
            <h3>🎯 Development Plan</h3>
            <div class="weeks-container">
                <div class="weeks-row"></div>
            </div>
        </div>
        <div id="metaDetails" class="meta-details"></div>
    `;
}

// Process form data
async function processForm() {
    try {
        // Validate and collect form data
        const formData = validateAndCollectFormData();
        
        // Send request and get response
        const responseData = await sendRequest(formData);
        
        // Process and display results
        await displayResults(responseData);
    } catch (error) {
        console.error('Process Form Error:', error);
        throw error; // Re-throw to be handled by the main handler
    }
}

// Validate and collect form data
function validateAndCollectFormData() {
    const requiredFields = ['university', 'major', 'graduationYear', 'targetCareer', 'language'];
    const formData = {};
    
    for (const field of requiredFields) {
        const element = document.getElementById(field);
        if (!element) {
            throw new Error(`Required field ${field} not found in form`);
        }
        const value = element.value.trim();
        if (!value) {
            element.focus();
            throw new Error(`Please fill in the field ${field.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
        }
        formData[field] = value;
    }
    
    return formData;
}

// Send request to server with retry mechanism
async function sendRequest(formData) {
    const maxRetries = 5;
    const baseTimeout = 15000; // 15 seconds base timeout
    const maxTimeout = 45000; // 45 seconds max timeout
    let lastError = null;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        // Calculate exponential backoff with jitter
        const baseDelay = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
        const jitter = Math.random() * 1000;
        const backoffDelay = Math.min(baseDelay + jitter, 10000);
        const timeout = Math.min(baseTimeout * attempt, maxTimeout);
        
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeout);
        
        try {
            console.log(`🔄 Request attempt ${attempt}/${maxRetries} (Timeout: ${timeout}ms)`);
            
            if (attempt > 1) {
                await new Promise(resolve => setTimeout(resolve, backoffDelay));
            }
            
            // First check internet connectivity
            try {
                await fetch('https://www.google.com/favicon.ico', { mode: 'no-cors' });
            } catch (e) {
                throw new Error('NO_INTERNET');
            }
            
            const response = await fetch(WEBHOOK_URL.trim(), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'Cache-Control': 'no-cache'
                },
                body: JSON.stringify(formData),
                signal: controller.signal,
                credentials: 'omit',
                mode: 'cors'
            });
            
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                throw new Error(`SERVER_ERROR_${response.status}`);
            }

            const responseText = await response.text();
            if (!responseText.trim()) {
                throw new Error('EMPTY_RESPONSE');
            }

            try {
                const responseData = JSON.parse(responseText);
                if (responseData?.message?.includes('Error in workflow')) {
                    throw new Error('WORKFLOW_ERROR');
                }
                return responseData;
            } catch (parseError) {
                console.error('JSON Parse Error:', parseError);
                throw new Error('INVALID_JSON');
            }
            
        } catch (error) {
            clearTimeout(timeoutId);
            console.error(`Attempt ${attempt} failed:`, error);
            lastError = error;
            
            // Log error details
            console.error(`Attempt ${attempt} failed:`, {
                name: error.name,
                message: error.message,
                code: error?.code
            });

            // Don't retry for certain errors
            if (error.message === 'NO_INTERNET') {
                throw error;
            }

            if (attempt === maxRetries) {
                throw error;
            }

            console.log(`🔄 Retrying in ${Math.round(backoffDelay)}ms...`);
            continue;
        }
    }
    
    throw lastError || new Error('فشل الاتصال بالخادم');
}

// Display results
async function displayResults(responseData) {
    if (!responseData) {
        throw new Error('لم يتم استلام أي بيانات من الخادم');
    }

    console.log("✅ البيانات المستلمة:", responseData);
    
    // معالجة وتنظيم البيانات
    const normalizedData = normalizeResponse(responseData);
    console.log('✅ البيانات المعالجة:', normalizedData);
    
    // Update UI
    showSuccess();
    
    const results = document.getElementById('results');
    if (results) {
        results.classList.remove('hidden');
        results.style.display = 'block';
        results.style.visibility = 'visible';
        results.style.opacity = '1';
    }
    
    const exportButton = document.getElementById('exportPdf');
    if (exportButton) {
        exportButton.disabled = false;
    }
    
    // Handle the response
    handleResponse(normalizedData);
}

// Function to render upskilling plan
function renderUpskillingPlan(plan) {
    const weeksRow = document.querySelector('#upskillingPlan .weeks-row');
    if (!weeksRow) {
        console.error('Weeks row container not found');
        return;
    }

    weeksRow.innerHTML = '';

    plan.forEach(week => {
        const weekCard = document.createElement('div');
        weekCard.className = 'week-card';
        weekCard.innerHTML = `
            <h4>Week ${week.week_number}</h4>
            <div class="week-content">
                <p><strong>🎯 Focus Skills:</strong></p>
                <div class="tags-container">${createTags(week.focus_skills)}</div>
                
                <p><strong>📝 Daily Activities:</strong></p>
                <ul>
                    ${week.daily_activities.map(activity => `<li>${activity}</li>`).join('')}
                </ul>
                
                <p><strong>📚 Resources:</strong></p>
                <div class="tags-container">${createTags(week.learning_resources)}</div>
                
                <p><strong>⏰ Time Commitment:</strong> ${week.time_commitment_hours}h/week</p>
                
                <p><strong>🎯 Expected Outcome:</strong></p>
                <p class="outcome">${week.expected_outcome}</p>
            </div>
        `;
        weeksRow.appendChild(weekCard);
    });
}

async function handleSubmit(event) {
    event.preventDefault();
    console.log('🟢 Form submission intercepted');
    hideError();

    try {
        const results = document.getElementById('results');
        if (!results) {
            throw new Error('خطأ في تحميل الصفحة. الرجاء تحديث الصفحة والمحاولة مرة أخرى.');
        }
        results.classList.add('hidden');
        
        // Initialize UI
        initializeResultsContainer(results);
        console.log('📝 Starting form submission process');
        showLoading();

        // Validate form elements exist
        const requiredFields = ['university', 'major', 'graduationYear', 'targetCareer', 'language'];
        const formData = {};
        
        for (const field of requiredFields) {
            const element = document.getElementById(field);
            if (!element) {
                throw new Error(`الحقل المطلوب ${field} غير موجود في النموذج`);
            }
            const value = element.value.trim();
            if (!value) {
                element.focus();
                throw new Error(`الرجاء تعبئة حقل ${field.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
            }
            formData[field] = value;
        }

        console.log('📦 Collected form data:', formData);
        console.log('🌐 Sending request to webhook:', WEBHOOK_URL);
        
        // Make API request with retries
        const maxRetries = 3;
        const timeout = 30000; // 30 seconds timeout
        let lastError = null;
        let responseData = null;
        
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeout);
            
            try {
                console.log(`🔄 إرسال الطلب (المحاولة ${attempt}/${maxRetries})...`);
                
                const response = await fetch(WEBHOOK_URL.trim(), {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify(formData),
                    redirect: "manual",
                    credentials: 'omit',
                    signal: controller.signal
                });
                
                clearTimeout(timeoutId);
                
                if (!response.ok) {
                    const errorText = await response.text().catch(() => null);
                    throw new Error(getErrorMessage(response.status, errorText));
                }
                
                const responseText = await response.text();
                responseData = JSON.parse(responseText);
                break; // نجاح! الخروج من حلقة المحاولات
                
            } catch (error) {
                clearTimeout(timeoutId);
                lastError = error;
                
                if (attempt === maxRetries) {
                    throw new Error(getErrorMessage(0, error.message));
                }
                
                console.log(`❌ فشلت المحاولة ${attempt}, جاري إعادة المحاولة بعد ${attempt} ثواني...`);
                await new Promise(resolve => setTimeout(resolve, attempt * 1000));
            }
        }

        if (!responseData) {
            throw new Error('لم يتم استلام أي بيانات من الخادم');
        }

        console.log("✅ البيانات المستلمة:", responseData);
        
        // معالجة وتنظيم البيانات
        const normalizedData = normalizeResponse(responseData);
        console.log('✅ البيانات المعالجة:', normalizedData);
        
        // Update UI
        showSuccess();
        if (results) {
            results.classList.remove('hidden');
            results.style.display = 'block';
            results.style.visibility = 'visible';
            results.style.opacity = '1';
        }
        
        const exportButton = document.getElementById('exportPdf');
        if (exportButton) {
            exportButton.disabled = false;
        }
        
        // Handle the response
        handleResponse(normalizedData);
        
        // Render recommended courses if available
        if (normalizedData.recommended_courses && normalizedData.recommended_courses.length > 0) {
            renderRecommendedCourses(normalizedData.recommended_courses);
        }
    } catch (error) {
        console.error('Error:', error);
        showError(error.message || 'An error occurred while analyzing your data');
    } finally {
        hideLoading();
    }
}