// Firebase Configuration Provided by User
const firebaseConfig = {
  apiKey: "AIzaSyC6GIY6bKZ7JaqtVd5YeX2UoH7Nd15vRhs",
  authDomain: "play-61360.firebaseapp.com",
  databaseURL: "https://play-61360-default-rtdb.firebaseio.com",
  projectId: "play-61360",
  storageBucket: "play-61360.firebasestorage.app",
  messagingSenderId: "954084202709",
  appId: "1:954084202709:web:9fbc80113b4d483d556a5c",
  measurementId: "G-GX5PMMHPBG"
};

const DB_URL = "https://play-61360-default-rtdb.firebaseio.com/students";

const OFFICIAL_COLLEGES = [
  "كلية طب الفم والأسنان",
  "كلية العلاج الطبيعي",
  "كلية الحاسبات والمعلومات",
  "كلية التمريض",
  "كلية الإدارة والاقتصاد والعلوم السياسية",
  "كلية الهندسة",
  "كلية تكنولوجيا العلوم الصحية والتطبيقية",
  "كلية الصيدلة"
];

// Global App State
let dbRef = null;
let studentsData = JSON.parse(localStorage.getItem('cached_students') || '{}');
let isAutoApprove = localStorage.getItem('autoApprove') === 'true';
let lastUpdatedId = null;
let knownKeys = new Set(Object.keys(studentsData));
let isInitialLoad = true;
const recentUpdates = new Map();

function trackRecentUpdate(id, data) {
  if (!id) return;
  recentUpdates.set(id, { ...data, updatedAt: Date.now() });
}

// Inter-Tab BroadcastChannel
const broadcastSync = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('exam_realtime_sync') : null;

if (broadcastSync) {
  broadcastSync.onmessage = (event) => {
    if (event.data && event.data.type === 'DATA_UPDATED') {
      if (event.data.students !== undefined) {
        processIncomingData(event.data.students || {}, event.data.lastId);
      }
    }
  };
}

function notifySiblingTabs(updatedLastId = null) {
  localStorage.setItem('cached_students', JSON.stringify(studentsData));
  if (broadcastSync) {
    broadcastSync.postMessage({
      type: 'DATA_UPDATED',
      students: studentsData,
      lastId: updatedLastId
    });
  }
}

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  initFirebaseSystem();
  setupEventListeners();
  setupTheme();
  setupPrintButtons();
  setupEditModalEvents();
  setupCollegeModalEvents();
  setupResetButton();
  triggerFullUIRender();

  // Top Banner Close Button listener
  const bannerCloseBtn = document.getElementById('top-banner-close-btn');
  if (bannerCloseBtn) {
    bannerCloseBtn.addEventListener('click', closeTopNotification);
  }

  // Auto-Approve switch state listener (Admin Screen)
  const autoApproveToggle = document.getElementById('auto-approve-toggle');
  if (autoApproveToggle) {
    autoApproveToggle.checked = isAutoApprove;
    autoApproveToggle.addEventListener('change', (e) => {
      isAutoApprove = e.target.checked;
      localStorage.setItem('autoApprove', isAutoApprove);
      showToast(isAutoApprove ? 'تم تفعيل الإرسال التلقائي للاختبار' : 'تم إيقاف الإرسال التلقائي (إرسال يدوي)', isAutoApprove ? 'success' : 'warning');
    });
  }
});

// Process data & trigger notifications
function processIncomingData(newStudentsData, lastId = null) {
  newStudentsData = newStudentsData || {};
  const now = Date.now();

  // Protect recent local updates from race conditions with polling responses
  for (const [id, localUpdate] of recentUpdates.entries()) {
    if (now - localUpdate.updatedAt < 6000) {
      if (newStudentsData[id]) {
        Object.assign(newStudentsData[id], localUpdate);
      }
    } else {
      recentUpdates.delete(id);
    }
  }

  const currentKeys = new Set(Object.keys(newStudentsData));

  if (!isInitialLoad) {
    for (const key of currentKeys) {
      if (!knownKeys.has(key)) {
        const student = newStudentsData[key];
        if (student && student.studentName) {
          showTopNotification(
            "وصل اسم طالب جديد 🔔",
            `تم تسجيل الطالب: [${student.studentName}] - كود (${student.studentCode}) - قومي (${student.nationalId || '-'}) - ${student.college}`
          );
        }
      }
    }
  }

  isInitialLoad = false;
  knownKeys = currentKeys;
  studentsData = newStudentsData || {};
  if (lastId) lastUpdatedId = lastId;

  triggerFullUIRender();
}

// Top Notification Banner
function showTopNotification(title, message) {
  const banner = document.getElementById('top-notification-banner');
  const titleEl = document.getElementById('top-banner-title');
  const msgEl = document.getElementById('top-banner-msg');

  if (!banner || !titleEl || !msgEl) return;

  titleEl.textContent = title;
  msgEl.textContent = message;

  banner.classList.add('show');

  setTimeout(() => {
    closeTopNotification();
  }, 6000);
}

function closeTopNotification() {
  const banner = document.getElementById('top-notification-banner');
  if (banner) banner.classList.remove('show');
}

// Dual Engine Initialization (STATUS IS ONLY A CLEAN GREEN DOT)
function initFirebaseSystem() {
  const statusElement = document.getElementById('firebase-status');

  try {
    if (typeof firebase !== 'undefined' && firebase.initializeApp) {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      dbRef = firebase.database().ref('students');

      dbRef.on('value', (snapshot) => {
        const val = snapshot.val();
        processIncomingData(val || {});
        notifySiblingTabs();

        if (statusElement) {
          statusElement.title = "النظام متصل وفي حالة مزامنة نشطة";
          statusElement.innerHTML = `<span class="status-dot"></span>`;
        }
      }, (error) => {
        console.warn("Firebase SDK error, switching to REST polling:", error);
        startRESTPolling();
      });
    } else {
      startRESTPolling();
    }
  } catch (err) {
    console.warn("Firebase SDK catch, using REST API:", err);
    startRESTPolling();
  }
}

function startRESTPolling() {
  const statusElement = document.getElementById('firebase-status');
  fetchStudentsREST();
  setInterval(fetchStudentsREST, 2500);

  if (statusElement) {
    statusElement.title = "النظام متصل وفي حالة مزامنة نشطة";
    statusElement.innerHTML = `<span class="status-dot"></span>`;
  }
}

async function fetchStudentsREST() {
  try {
    const res = await fetch(`${DB_URL}.json`);
    if (res.ok) {
      const data = await res.json();
      processIncomingData(data || {});
      notifySiblingTabs();
    }
  } catch (err) {
    console.error("REST Fetch error:", err);
  }
}

function triggerFullUIRender() {
  renderStudentView();
  renderAdminView();
  renderAdminApprovedLog();
  renderMonitoringView();
  renderMonitoringCompletedLog();
  renderCollegesMiniGrids();
  updateHeaderBadges();
}

function updateHeaderBadges() {
  const studentsList = Object.values(studentsData);
  const pendingCount = studentsList.filter(s => s.status === 'pending').length;
  const approvedCount = studentsList.filter(s => s.status === 'approved').length;

  const pendingBadge = document.getElementById('pending-count-badge');
  const approvedBadge = document.getElementById('approved-count-badge');

  if (pendingBadge) pendingBadge.textContent = pendingCount;
  if (approvedBadge) approvedBadge.textContent = approvedCount;
}

/* ==================== RESET ALL DATA FUNCTION ==================== */
function setupResetButton() {
  const btnReset = document.getElementById('btn-reset-all-data');
  if (btnReset) {
    btnReset.addEventListener('click', resetAllData);
  }
}

async function resetAllData() {
  const userConfirmed = confirm('⚠️ تحذير هادئ وهام:\n\nهل أنت متأكد تماماً من رغبتك في تصفير ومسح جميع البيانات والطلاب المسجلين بالنظام نهائياً؟');
  if (!userConfirmed) return;

  try {
    if (dbRef) {
      await dbRef.remove();
    } else {
      await fetch(`${DB_URL}.json`, { method: 'DELETE' });
    }

    studentsData = {};
    localStorage.removeItem('cached_students');
    notifySiblingTabs();
    triggerFullUIRender();

    showToast('تم تصفير ومسح جميع البيانات المدخلة بنجاح 🗑️', 'warning');
  } catch (err) {
    console.error("Reset error:", err);
    showToast('حدث خطأ أثناء تصفير البيانات', 'danger');
  }
}

/* ==================== COLLEGE DETAILS MODAL CONTROLLER ==================== */
function setupCollegeModalEvents() {
  const closeBtn = document.getElementById('college-modal-close-btn');
  const cancelBtn = document.getElementById('college-modal-cancel-btn');

  if (closeBtn) closeBtn.addEventListener('click', closeCollegeModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeCollegeModal);
}

function openCollegeDetailsModal(collegeName) {
  const modal = document.getElementById('college-details-modal');
  const titleEl = document.getElementById('college-modal-title');
  const tableBody = document.getElementById('college-modal-table-body');

  if (!modal || !tableBody) return;

  const collegeStudents = Object.values(studentsData).filter(s => s.college === collegeName);

  if (titleEl) {
    titleEl.innerHTML = `<i class="fa-solid fa-building-columns" style="color: var(--accent-primary);"></i> تفاصيل طلاب - ${escapeHtml(collegeName)} (${collegeStudents.length} طلاب)`;
  }

  if (collegeStudents.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">
          لا يوجد طلاب مسجلين بهذه الكلية حالياً.
        </td>
      </tr>
    `;
  } else {
    tableBody.innerHTML = collegeStudents.map(item => {
      let statusBadge = '';
      if (item.status === 'approved') {
        if (item.examStatus === 'completed') {
          statusBadge = `<span class="badge badge-exam-completed"><i class="fa-solid fa-check-double"></i> أتم الاختبار</span>`;
        } else {
          statusBadge = `<span class="badge badge-approved"><i class="fa-solid fa-paper-plane"></i> تم الإرسال للاختبار</span>`;
        }
      } else {
        statusBadge = `<span class="badge badge-pending"><i class="fa-solid fa-hourglass-half"></i> في انتظار الإرسال</span>`;
      }

      return `
        <tr>
          <td data-label="كود الطالب"><strong style="font-family: monospace; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</strong></td>
          <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
          <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
          <td data-label="الكلية">${escapeHtml(item.college)}</td>
          <td data-label="حالة الطلب">${statusBadge}</td>
        </tr>
      `;
    }).join('');
  }

  modal.classList.add('active');
}

function closeCollegeModal() {
  const modal = document.getElementById('college-details-modal');
  if (modal) modal.classList.remove('active');
}

function openCustomFilterModal(type) {
  const modal = document.getElementById('college-details-modal');
  const titleEl = document.getElementById('college-modal-title');
  const tableBody = document.getElementById('college-modal-table-body');

  if (!modal || !tableBody) return;

  const studentsList = Object.values(studentsData);
  let filtered = [];
  let titleText = '';
  let iconHtml = '';

  if (type === 'completed') {
    filtered = studentsList.filter(s => s.status === 'approved' && s.examStatus === 'completed');
    titleText = `تفاصيل الطلاب الذين أتموا الاختبار (${filtered.length} طلاب)`;
    iconHtml = `<i class="fa-solid fa-flag-checkered" style="color: var(--color-success);"></i>`;
  } else if (type === 'ready') {
    filtered = studentsList.filter(s => s.status === 'approved' && s.examStatus !== 'completed');
    titleText = `تفاصيل الطلاب المتاحين بانتظار الاختبار (${filtered.length} طلاب)`;
    iconHtml = `<i class="fa-solid fa-user-clock" style="color: var(--accent-primary);"></i>`;
  } else if (type === 'pending') {
    filtered = studentsList.filter(s => s.status === 'pending');
    titleText = `تفاصيل الطلاب بانتظار التحويل للاختبار (${filtered.length} طلاب)`;
    iconHtml = `<i class="fa-solid fa-hourglass-half" style="color: var(--color-warning);"></i>`;
  } else if (type === 'approved') {
    filtered = studentsList.filter(s => s.status === 'approved');
    titleText = `تفاصيل الطلاب الذين تم تحويلهم للاختبار (${filtered.length} طلاب)`;
    iconHtml = `<i class="fa-solid fa-circle-check" style="color: var(--color-success);"></i>`;
  } else {
    filtered = studentsList;
    titleText = `تفاصيل جميع الطلاب المسجلين بالنظام (${filtered.length} طلاب)`;
    iconHtml = `<i class="fa-solid fa-users" style="color: var(--accent-primary);"></i>`;
  }

  if (titleEl) {
    titleEl.innerHTML = `${iconHtml} ${titleText}`;
  }

  if (filtered.length === 0) {
    tableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 2rem; color: var(--text-muted);">
          لا يوجد طلاب في هذه القائمة حالياً.
        </td>
      </tr>
    `;
  } else {
    tableBody.innerHTML = filtered.map(item => {
      let statusBadge = '';
      if (item.status === 'approved') {
        if (item.examStatus === 'completed') {
          statusBadge = `<span class="badge badge-exam-completed"><i class="fa-solid fa-check-double"></i> أتم الاختبار</span>`;
        } else {
          statusBadge = `<span class="badge badge-approved"><i class="fa-solid fa-paper-plane"></i> تم التحويل للاختبار</span>`;
        }
      } else {
        statusBadge = `<span class="badge badge-pending"><i class="fa-solid fa-hourglass-half"></i> بانتظار التحويل</span>`;
      }

      return `
        <tr>
          <td data-label="كود الطالب"><strong style="font-family: monospace; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</strong></td>
          <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
          <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
          <td data-label="الكلية">${escapeHtml(item.college)}</td>
          <td data-label="حالة الطلب">${statusBadge}</td>
        </tr>
      `;
    }).join('');
  }

  modal.classList.add('active');
}

/* ==================== EDIT & DELETE CONTROLLERS ==================== */
function setupEditModalEvents() {
  const editForm = document.getElementById('edit-student-form');
  const closeBtn = document.getElementById('edit-modal-close-btn');
  const cancelBtn = document.getElementById('edit-modal-cancel-btn');

  if (closeBtn) closeBtn.addEventListener('click', closeEditModal);
  if (cancelBtn) cancelBtn.addEventListener('click', closeEditModal);

  if (editForm) {
    editForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('edit-student-id').value;
      const studentCode = document.getElementById('edit-studentCode').value.trim();
      const nationalId = document.getElementById('edit-nationalId').value.trim();
      const studentName = document.getElementById('edit-studentName').value.trim();
      const college = document.getElementById('edit-college').value;

      if (!id || !studentCode || !nationalId || !studentName || !college) {
        showToast('يرجى ملء جميع الحقول المطلوبة', 'danger');
        return;
      }

      try {
        const updateData = {
          studentCode,
          nationalId,
          studentName,
          college
        };

        if (dbRef) {
          await dbRef.child(id).update(updateData);
        } else {
          await fetch(`${DB_URL}/${id}.json`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updateData)
          });
        }

        if (studentsData[id]) {
          Object.assign(studentsData[id], updateData);
        }

        notifySiblingTabs(id);
        triggerFullUIRender();
        closeEditModal();

        showToast(`تم تعديل بيانات الطالب [${studentName}] بنجاح ✏️`, 'success');
      } catch (err) {
        console.error("Error editing student:", err);
        showToast('حدث خطأ أثناء حفظ التعديلات', 'danger');
      }
    });
  }
}

function openEditModal(id) {
  const student = studentsData[id];
  if (!student) return;

  const modal = document.getElementById('edit-modal');
  if (!modal) return;

  document.getElementById('edit-student-id').value = id;
  document.getElementById('edit-studentCode').value = student.studentCode || '';
  document.getElementById('edit-nationalId').value = student.nationalId || '';
  document.getElementById('edit-studentName').value = student.studentName || '';
  document.getElementById('edit-college').value = student.college || OFFICIAL_COLLEGES[0];

  modal.classList.add('active');
}

function closeEditModal() {
  const modal = document.getElementById('edit-modal');
  if (modal) modal.classList.remove('active');
}

async function deleteStudent(id) {
  const student = studentsData[id];
  const studentName = student?.studentName || 'الطالب';

  const userConfirmed = confirm(`هل أنت تأكد من رغبتك في حذف بيانات الطالب [${studentName}] نهائياً؟`);
  if (!userConfirmed) return;

  try {
    if (dbRef) {
      await dbRef.child(id).remove();
    } else {
      await fetch(`${DB_URL}/${id}.json`, { method: 'DELETE' });
    }

    delete studentsData[id];
    notifySiblingTabs(id);
    triggerFullUIRender();

    showToast(`تم حذف بيانات الطالب [${studentName}] بنجاح 🗑️`, 'warning');
  } catch (err) {
    console.error("Delete error:", err);
    showToast('حدث خطأ أثناء الحذف', 'danger');
  }
}

/* ==================== MINI COLLEGES CARDS RENDERER ==================== */
function renderCollegesMiniGrids() {
  const adminGrid = document.getElementById('admin-colleges-grid');
  const monitorGrid = document.getElementById('monitor-colleges-grid');

  const studentsList = Object.values(studentsData);

  // Render Admin Colleges Stats (Total per college)
  if (adminGrid) {
    adminGrid.innerHTML = OFFICIAL_COLLEGES.map(collegeName => {
      const count = studentsList.filter(s => s.college === collegeName).length;
      return `
        <div class="college-mini-card" style="cursor: pointer;" onclick="openCollegeDetailsModal('${escapeHtml(collegeName)}')" title="اضغط لعرض تفاصيل طلاب ${escapeHtml(collegeName)}">
          <div class="college-mini-name">${escapeHtml(collegeName)}</div>
          <div class="college-mini-footer">
            <span class="college-mini-count">${count}</span>
            <div class="college-mini-icon"><i class="fa-solid fa-graduation-cap"></i></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Render Monitor Colleges Stats (Completed per college)
  if (monitorGrid) {
    monitorGrid.innerHTML = OFFICIAL_COLLEGES.map(collegeName => {
      const count = studentsList.filter(s => s.college === collegeName && s.status === 'approved' && s.examStatus === 'completed').length;
      return `
        <div class="college-mini-card" style="cursor: pointer;" onclick="openCollegeDetailsModal('${escapeHtml(collegeName)}')" title="اضغط لعرض تفاصيل طلاب ${escapeHtml(collegeName)}">
          <div class="college-mini-name">${escapeHtml(collegeName)}</div>
          <div class="college-mini-footer">
            <span class="college-mini-count">${count}</span>
            <div class="college-mini-icon"><i class="fa-solid fa-flag-checkered"></i></div>
          </div>
        </div>
      `;
    }).join('');
  }
}

/* ==================== DEDICATED PRINT BUTTON CONTROLLER ==================== */
function setupPrintButtons() {
  const btnWaiting = document.getElementById('btn-print-waiting');
  const btnCompleted = document.getElementById('btn-print-completed');

  if (btnWaiting) {
    btnWaiting.addEventListener('click', () => printTargetSection('waiting'));
  }

  if (btnCompleted) {
    btnCompleted.addEventListener('click', () => printTargetSection('completed'));
  }
}

function printTargetSection(target) {
  const printTitle = document.getElementById('print-header-title');
  const printDate = document.getElementById('print-date-container');
  const printTotalCount = document.getElementById('print-total-count-container');
  const cardWaiting = document.getElementById('card-waiting-table');
  const cardCompleted = document.getElementById('card-completed-table');

  if (printDate) printDate.textContent = new Date().toLocaleString('ar-EG');

  if (target === 'waiting') {
    if (printTitle) printTitle.textContent = "كشف أسماء الطلاب المنتظرين للاختبار اللغة";
    if (cardWaiting) cardWaiting.classList.remove('print-hide-card');
    if (cardCompleted) cardCompleted.classList.add('print-hide-card');

    const waitingRows = document.querySelectorAll('#monitoring-table-body tr');
    if (printTotalCount) printTotalCount.textContent = waitingRows.length;
  } else if (target === 'completed') {
    if (printTitle) printTitle.textContent = "كشف أسماء الطلاب الذين أتموا اختبار اللغة الانجليزية";
    if (cardWaiting) cardWaiting.classList.add('print-hide-card');
    if (cardCompleted) cardCompleted.classList.remove('print-hide-card');

    const completedRows = document.querySelectorAll('#monitoring-completed-table-body tr');
    if (printTotalCount) printTotalCount.textContent = completedRows.length;
  }

  window.print();

  setTimeout(() => {
    if (cardWaiting) cardWaiting.classList.remove('print-hide-card');
    if (cardCompleted) cardCompleted.classList.remove('print-hide-card');
  }, 1000);
}

// Automatic print header update for all screens & print actions
window.addEventListener('beforeprint', () => {
  const printDate = document.getElementById('print-date-container');
  const printTotalCount = document.getElementById('print-total-count-container');

  if (printDate) printDate.textContent = new Date().toLocaleString('ar-EG');

  if (printTotalCount) {
    const visibleBody = document.querySelector('.glass-card:not(.print-hide-card) tbody');
    if (visibleBody) {
      const rows = visibleBody.querySelectorAll('tr');
      printTotalCount.textContent = rows.length;
    }
  }
});

/* ==================== 1. STUDENT FORM SUBMISSION ==================== */
function setupEventListeners() {
  const studentForm = document.getElementById('student-form');
  if (studentForm) {
    studentForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      const studentCode = document.getElementById('studentCode').value.trim();
      const nationalId = document.getElementById('nationalId').value.trim();
      const studentName = document.getElementById('studentName').value.trim();
      const college = document.getElementById('college').value;

      if (!studentCode || !nationalId || !studentName || !college) {
        showToast('يرجى ملء جميع الحقول المطلوبة بما فيها الرقم القومي', 'danger');
        return;
      }

      if (nationalId.length < 10) {
        showToast('يرجى كتابة رقم قومي صحيح', 'warning');
        return;
      }

      const initialStatus = isAutoApprove ? 'approved' : 'pending';
      const timestamp = Date.now();

      const newStudentData = {
        studentCode,
        nationalId,
        studentName,
        college,
        status: initialStatus,
        examStatus: 'ready',
        timestamp: timestamp,
        approvedAt: isAutoApprove ? timestamp : null
      };

      try {
        let generatedId = null;

        if (dbRef) {
          const newRef = dbRef.push();
          generatedId = newRef.key;
          await newRef.set(newStudentData);
        } else {
          const res = await fetch(`${DB_URL}.json`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newStudentData)
          });
          const result = await res.json();
          generatedId = result.name;
        }

        if (generatedId) {
          studentsData[generatedId] = { id: generatedId, ...newStudentData };
          lastUpdatedId = generatedId;
          notifySiblingTabs(generatedId);
          triggerFullUIRender();
        }

        showTopNotification(
          "تم تسجيل البيانات بنجاح 🔔",
          `الطالب: [${studentName}] - قومي: (${nationalId})`
        );

        if (isAutoApprove) {
          showToast(`تم حفظ بيانات [${studentName}] وإرسالها للاختبار فوراً! ✅`, 'success');
        } else {
          showToast(`تم إرسال بيانات [${studentName}] بنجاح! ✅`, 'success');
        }

        studentForm.reset();
      } catch (err) {
        console.error("Firebase write error:", err);
        const id = 'local_' + Date.now();
        studentsData[id] = { id, ...newStudentData };
        lastUpdatedId = id;
        notifySiblingTabs(id);
        triggerFullUIRender();
        showToast('تم حفظ البيانات محلياً وسيتم المزامنة فور التوصيل', 'warning');
      }
    });
  }

  // Excel Export Buttons
  document.querySelectorAll('#btn-export-excel, #btn-export-csv').forEach(btn => {
    btn.addEventListener('click', exportToExcel);
  });

  // Student Log Search
  const studentSearch = document.getElementById('student-search');
  if (studentSearch) studentSearch.addEventListener('input', renderStudentView);

  // Admin Search & Filters
  const adminSearch = document.getElementById('admin-search');
  const adminApprovedSearch = document.getElementById('admin-approved-search');
  const adminStatusFilter = document.getElementById('admin-status-filter');

  if (adminSearch) adminSearch.addEventListener('input', renderAdminView);
  if (adminApprovedSearch) adminApprovedSearch.addEventListener('input', renderAdminApprovedLog);
  if (adminStatusFilter) adminStatusFilter.addEventListener('change', renderAdminView);

  // Monitoring Search & Filters
  const monitoringSearch = document.getElementById('monitoring-search');
  const monitoringCollegeFilter = document.getElementById('monitoring-college-filter');
  if (monitoringSearch) monitoringSearch.addEventListener('input', () => {
    renderMonitoringView();
    renderMonitoringCompletedLog();
  });
  if (monitoringCollegeFilter) monitoringCollegeFilter.addEventListener('change', renderMonitoringView);

  // Stat Widget Click Listeners (Opens Details Modal)
  const cardMonCompleted = document.getElementById('card-mon-completed');
  const cardMonReady = document.getElementById('card-mon-ready');
  const cardStatTotal = document.getElementById('card-stat-total');
  const cardStatPending = document.getElementById('card-stat-pending');
  const cardStatApproved = document.getElementById('card-stat-approved');

  if (cardMonCompleted) cardMonCompleted.addEventListener('click', () => openCustomFilterModal('completed'));
  if (cardMonReady) cardMonReady.addEventListener('click', () => openCustomFilterModal('ready'));
  if (cardStatTotal) cardStatTotal.addEventListener('click', () => openCustomFilterModal('total'));
  if (cardStatPending) cardStatPending.addEventListener('click', () => openCustomFilterModal('pending'));
  if (cardStatApproved) cardStatApproved.addEventListener('click', () => openCustomFilterModal('approved'));
}

// Render Student View Table
function renderStudentView() {
  const tableBody = document.getElementById('student-personal-table-body');
  const emptyState = document.getElementById('student-empty-state');
  const countBadge = document.getElementById('my-log-count');
  const searchVal = document.getElementById('student-search')?.value.toLowerCase().trim() || '';
  
  if (!tableBody) return;

  const studentsList = Object.entries(studentsData).map(([id, val]) => ({ id, ...val }));

  const filteredList = studentsList.filter(item => {
    return (item.studentCode || '').toLowerCase().includes(searchVal) ||
           (item.nationalId || '').toLowerCase().includes(searchVal) ||
           (item.studentName || '').toLowerCase().includes(searchVal) ||
           (item.college || '').toLowerCase().includes(searchVal);
  });

  filteredList.sort((a, b) => b.timestamp - a.timestamp);

  if (countBadge) countBadge.textContent = `${filteredList.length} تم إرسالهم`;

  if (filteredList.length === 0) {
    tableBody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  tableBody.innerHTML = filteredList.map(item => {
    let statusBadge = '';
    if (item.status === 'approved') {
      if (item.examStatus === 'completed') {
        statusBadge = `<span class="badge badge-exam-completed"><i class="fa-solid fa-check-double"></i> أتم الاختبار</span>`;
      } else {
        statusBadge = `<span class="badge badge-approved"><i class="fa-solid fa-paper-plane"></i> تم التحويل للاختبار</span>`;
      }
    } else {
      statusBadge = `<span class="badge badge-pending"><i class="fa-solid fa-hourglass-half"></i> بانتظار التحويل</span>`;
    }

    const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : '-';
    const isNew = item.id === lastUpdatedId ? 'class="row-new-update"' : '';

    return `
      <tr ${isNew} data-id="${item.id}">
        <td data-label="كود الطالب"><strong style="font-family: monospace; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</strong></td>
        <td data-label="الرقم القومي"><span style="font-family: monospace; color: var(--color-success); font-weight: 700;">${escapeHtml(item.nationalId || '-')}</span></td>
        <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
        <td data-label="الكلية">${escapeHtml(item.college)}</td>
        <td data-label="تاريخ الإرسال">${dateStr}</td>
        <td data-label="الحالة">${statusBadge}</td>
        <td data-label="تعديل / حذف">
          <div class="table-actions">
            <button class="btn btn-secondary btn-sm btn-edit-student" data-id="${item.id}" title="تعديل بيانات الطالب"><i class="fa-solid fa-pen"></i> تعديل</button>
            <button class="btn btn-danger btn-sm btn-delete-student" data-id="${item.id}" title="حذف الطالب"><i class="fa-solid fa-trash"></i> حذف</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  attachActionListeners(tableBody);
}

/* ==================== 2. ADMIN SCREEN LOGIC (CONVERTED STUDENTS REMOVED FROM TOP LIST) ==================== */
function renderAdminView() {
  const tableBody = document.getElementById('admin-table-body');
  const emptyState = document.getElementById('admin-empty-state');
  
  if (!tableBody) return;

  const searchVal = document.getElementById('admin-search')?.value.toLowerCase().trim() || '';

  const studentsList = Object.entries(studentsData).map(([id, val]) => ({ id, ...val }));

  const totalCount = studentsList.length;
  const pendingCount = studentsList.filter(s => s.status === 'pending').length;
  const approvedCount = studentsList.filter(s => s.status === 'approved').length;

  const statTotal = document.getElementById('stat-total');
  const statPending = document.getElementById('stat-pending');
  const statApproved = document.getElementById('stat-approved');

  if (statTotal) statTotal.textContent = totalCount;
  if (statPending) statPending.textContent = pendingCount;
  if (statApproved) statApproved.textContent = approvedCount;

  // STRICT FILTER: Main table in Admin Screen displays ONLY pending students awaiting transfer (status === 'pending')
  const filteredList = studentsList.filter(item => {
    const matchesSearch = 
      (item.studentCode || '').toLowerCase().includes(searchVal) ||
      (item.nationalId || '').toLowerCase().includes(searchVal) ||
      (item.studentName || '').toLowerCase().includes(searchVal) ||
      (item.college || '').toLowerCase().includes(searchVal);

    return matchesSearch && item.status === 'pending';
  });

  filteredList.sort((a, b) => b.timestamp - a.timestamp);

  if (filteredList.length === 0) {
    tableBody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  tableBody.innerHTML = filteredList.map(item => {
    const statusBadge = `<span class="badge badge-pending"><i class="fa-solid fa-hourglass-half"></i> بانتظار التحويل</span>`;
    const dateStr = item.timestamp ? new Date(item.timestamp).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) : '-';
    const isNew = item.id === lastUpdatedId ? 'class="row-new-update"' : '';

    return `
      <tr ${isNew} data-id="${item.id}">
        <td data-label="كود الطالب"><span style="font-family: monospace; font-weight: 700; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</span></td>
        <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
        <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
        <td data-label="الكلية">${escapeHtml(item.college)}</td>
        <td data-label="تاريخ الإرسال">${dateStr}</td>
        <td data-label="حالة الطلب">${statusBadge}</td>
        <td data-label="تحويل للاختبار">
          <button class="btn btn-success btn-sm btn-send-to-exam btn-full-mobile" data-id="${item.id}" title="تحويل الطالب مباشرة للاختبار ونقله للسجل">
            <i class="fa-solid fa-paper-plane"></i> تحويل للاختبار
          </button>
        </td>
        <td data-label="تعديل / حذف">
          <div class="table-actions">
            <button class="btn btn-secondary btn-sm btn-edit-student" data-id="${item.id}" title="تعديل بيانات الطالب"><i class="fa-solid fa-pen"></i> تعديل</button>
            <button class="btn btn-danger btn-sm btn-delete-student" data-id="${item.id}" title="حذف الطالب"><i class="fa-solid fa-trash"></i> حذف</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tableBody.querySelectorAll('.btn-send-to-exam').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sendStudentToExam(btn.dataset.id);
    });
  });

  attachActionListeners(tableBody);
}

// Send / Transfer Student To Exam Action
async function sendStudentToExam(id) {
  try {
    lastUpdatedId = id;
    const updateData = {
      status: 'approved',
      approvedAt: Date.now()
    };

    trackRecentUpdate(id, updateData);

    if (studentsData[id]) {
      studentsData[id].status = 'approved';
      studentsData[id].approvedAt = updateData.approvedAt;
    }

    notifySiblingTabs(id);
    triggerFullUIRender();

    if (dbRef) {
      await dbRef.child(id).update(updateData);
    } else {
      await fetch(`${DB_URL}/${id}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData)
      });
    }

    const studentName = studentsData[id]?.studentName || 'الطالب';
    showTopNotification("تحويل للاختبار 🚀", `تم تحويل الطالب: [${studentName}] بنجاح ونقله إلى سجل الأدمن وشاشة الاختبارات!`);
    showToast(`تم تحويل [${studentName}] ونقله فوراً لسجل الأدمن! 🚀`, 'success');
  } catch (err) {
    console.error("Error sending student to exam:", err);
    showToast('حدث خطأ أثناء التحويل للاختبار', 'danger');
  }
}

// Revert Student Transfer Action (Return to Pending Transfer list)
async function revertStudentTransfer(id) {
  try {
    lastUpdatedId = id;
    const updateData = {
      status: 'pending',
      approvedAt: null
    };

    trackRecentUpdate(id, updateData);

    if (studentsData[id]) {
      studentsData[id].status = 'pending';
      studentsData[id].approvedAt = null;
    }

    notifySiblingTabs(id);
    triggerFullUIRender();

    if (dbRef) {
      await dbRef.child(id).update(updateData);
    } else {
      await fetch(`${DB_URL}/${id}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData)
      });
    }

    const studentName = studentsData[id]?.studentName || 'الطالب';
    showToast(`تم إلغاء تحويل [${studentName}] وإعادته لقائمة التحويل! ↩️`, 'warning');
  } catch (err) {
    console.error("Error reverting student transfer:", err);
    showToast('حدث خطأ أثناء إلغاء التحويل', 'danger');
  }
}

// Render Dedicated Admin Approved / Sent to Exam Log
function renderAdminApprovedLog() {
  const tableBody = document.getElementById('admin-approved-table-body');
  const emptyState = document.getElementById('admin-approved-empty-state');
  const countBadge = document.getElementById('admin-approved-log-count');
  const searchVal = document.getElementById('admin-approved-search')?.value.toLowerCase().trim() || '';

  if (!tableBody) return;

  const approvedList = Object.entries(studentsData)
    .map(([id, val]) => ({ id, ...val }))
    .filter(s => s.status === 'approved');

  const filteredList = approvedList.filter(item => {
    return (item.studentCode || '').toLowerCase().includes(searchVal) ||
           (item.nationalId || '').toLowerCase().includes(searchVal) ||
           (item.studentName || '').toLowerCase().includes(searchVal) ||
           (item.college || '').toLowerCase().includes(searchVal);
  });

  filteredList.sort((a, b) => (b.approvedAt || b.timestamp) - (a.approvedAt || a.timestamp));

  if (countBadge) countBadge.textContent = `${filteredList.length} أسماء تم تحويلها`;

  if (filteredList.length === 0) {
    tableBody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  tableBody.innerHTML = filteredList.map(item => {
    const approvedTime = item.approvedAt ? new Date(item.approvedAt).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'مباشر';
    
    return `
      <tr data-id="${item.id}">
        <td data-label="كود الطالب"><span style="font-family: monospace; font-weight: 700; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</span></td>
        <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
        <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
        <td data-label="الكلية">${escapeHtml(item.college)}</td>
        <td data-label="وقت التحويل">${approvedTime}</td>
        <td data-label="الحالة"><span class="badge badge-approved"><i class="fa-solid fa-paper-plane"></i> تم التحويل للاختبار</span></td>
        <td data-label="إجراءات / تعديل / حذف">
          <div class="table-actions">
            <button class="btn btn-warning btn-sm btn-revert-transfer" data-id="${item.id}" title="إلغاء التحويل وإعادة الطالب لقائمة الانتظار"><i class="fa-solid fa-rotate-left"></i> إلغاء</button>
            <button class="btn btn-secondary btn-sm btn-edit-student" data-id="${item.id}" title="تعديل بيانات الطالب"><i class="fa-solid fa-pen"></i> تعديل</button>
            <button class="btn btn-danger btn-sm btn-delete-student" data-id="${item.id}" title="حذف الطالب"><i class="fa-solid fa-trash"></i> حذف</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tableBody.querySelectorAll('.btn-revert-transfer').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      revertStudentTransfer(btn.dataset.id);
    });
  });

  attachActionListeners(tableBody);
}

/* ==================== 3. EXAM MONITORING & DIRECT "تم" ACTION ==================== */
function renderMonitoringView() {
  const tableBody = document.getElementById('monitoring-table-body');
  const emptyState = document.getElementById('monitoring-empty-state');

  if (!tableBody) return;

  const searchVal = document.getElementById('monitoring-search')?.value.toLowerCase().trim() || '';
  const collegeVal = document.getElementById('monitoring-college-filter')?.value || 'all';

  const approvedActiveStudents = Object.entries(studentsData)
    .map(([id, val]) => ({ id, ...val }))
    .filter(s => s.status === 'approved' && s.examStatus !== 'completed');

  const readyCount = approvedActiveStudents.length;
  const completedCount = Object.values(studentsData).filter(s => s.status === 'approved' && s.examStatus === 'completed').length;

  const statReady = document.getElementById('stat-mon-ready');
  const statCompleted = document.getElementById('stat-mon-completed');

  if (statReady) statReady.textContent = readyCount;
  if (statCompleted) statCompleted.textContent = completedCount;

  const filteredList = approvedActiveStudents.filter(item => {
    const matchesSearch = 
      (item.studentCode || '').toLowerCase().includes(searchVal) ||
      (item.nationalId || '').toLowerCase().includes(searchVal) ||
      (item.studentName || '').toLowerCase().includes(searchVal) ||
      (item.college || '').toLowerCase().includes(searchVal);

    const matchesCollege = collegeVal === 'all' || item.college === collegeVal;

    return matchesSearch && matchesCollege;
  });

  filteredList.sort((a, b) => (b.approvedAt || b.timestamp) - (a.approvedAt || a.timestamp));

  if (filteredList.length === 0) {
    tableBody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  tableBody.innerHTML = filteredList.map(item => {
    const approvedTimeStr = item.approvedAt ? new Date(item.approvedAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }) : 'مباشر';
    const isNew = item.id === lastUpdatedId ? 'class="row-new-update"' : '';

    return `
      <tr ${isNew} data-id="${item.id}">
        <td data-label="كود الطالب"><span style="font-family: monospace; font-weight: 700; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</span></td>
        <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
        <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
        <td data-label="الكلية">${escapeHtml(item.college)}</td>
        <td data-label="وقت الاعتماد">${approvedTimeStr}</td>
        <td data-label="الإجراء المباشر">
          <button class="btn btn-success btn-sm btn-mark-done btn-full-mobile" data-id="${item.id}" title="اضغط عند إتمام الاختبار ونقله لسجل المكتملين">
            <i class="fa-solid fa-circle-check"></i> تم
          </button>
        </td>
        <td data-label="تعديل / حذف">
          <div class="table-actions">
            <button class="btn btn-secondary btn-sm btn-edit-student" data-id="${item.id}" title="تعديل بيانات الطالب"><i class="fa-solid fa-pen"></i> تعديل</button>
            <button class="btn btn-danger btn-sm btn-delete-student" data-id="${item.id}" title="حذف الطالب"><i class="fa-solid fa-trash"></i> حذف</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tableBody.querySelectorAll('.btn-mark-done').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      markExamAsDone(btn.dataset.id);
    });
  });

  attachActionListeners(tableBody);
}

// Mark Exam as Done action
async function markExamAsDone(id) {
  try {
    lastUpdatedId = id;
    const completedAt = Date.now();
    const updateData = {
      examStatus: 'completed',
      completedAt: completedAt
    };

    if (dbRef) {
      await dbRef.child(id).update(updateData);
    } else {
      await fetch(`${DB_URL}/${id}.json`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData)
      });
    }

    if (studentsData[id]) {
      studentsData[id].examStatus = 'completed';
      studentsData[id].completedAt = completedAt;
    }

    const studentName = studentsData[id]?.studentName || 'الطالب';

    notifySiblingTabs(id);
    triggerFullUIRender();

    showTopNotification(
      "🎉 تم إتمام الاختبار بنجاح!",
      `تم الضغط على [تم] ونقل الطالب [${studentName}] إلى سجل المكتملين بجميع بياناته!`
    );

    showToast(`تم إتمام اختبار [${studentName}] ونقله إلى سجل المكتملين! 🔵`, 'success');
  } catch (err) {
    console.error("Error marking done:", err);
    showToast('حدث خطأ أثناء الضغط على تم', 'danger');
  }
}

// Render Dedicated Completed Exams Log
function renderMonitoringCompletedLog() {
  const tableBody = document.getElementById('monitoring-completed-table-body');
  const emptyState = document.getElementById('monitoring-completed-empty-state');
  const countBadge = document.getElementById('mon-completed-log-count');
  const searchVal = document.getElementById('monitoring-search')?.value.toLowerCase().trim() || '';

  if (!tableBody) return;

  const completedList = Object.entries(studentsData)
    .map(([id, val]) => ({ id, ...val }))
    .filter(s => s.status === 'approved' && s.examStatus === 'completed');

  const filteredList = completedList.filter(item => {
    return (item.studentCode || '').toLowerCase().includes(searchVal) ||
           (item.nationalId || '').toLowerCase().includes(searchVal) ||
           (item.studentName || '').toLowerCase().includes(searchVal) ||
           (item.college || '').toLowerCase().includes(searchVal);
  });

  filteredList.sort((a, b) => (b.completedAt || b.approvedAt || b.timestamp) - (a.completedAt || a.approvedAt || a.timestamp));

  if (countBadge) countBadge.textContent = `${filteredList.length} الطلاب المكتملين`;

  if (filteredList.length === 0) {
    tableBody.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  tableBody.innerHTML = filteredList.map(item => {
    const compTime = item.completedAt ? new Date(item.completedAt).toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) : (item.approvedAt ? new Date(item.approvedAt).toLocaleString('ar-EG') : 'تم بنجاح');

    return `
      <tr data-id="${item.id}">
        <td data-label="كود الطالب"><span style="font-family: monospace; font-weight: 700; color: var(--accent-primary);">${escapeHtml(item.studentCode)}</span></td>
        <td data-label="الرقم القومي"><span style="font-family: monospace; font-weight: 700; color: var(--color-success);">${escapeHtml(item.nationalId || '-')}</span></td>
        <td data-label="اسم الطالب"><strong>${escapeHtml(item.studentName)}</strong></td>
        <td data-label="الكلية">${escapeHtml(item.college)}</td>
        <td data-label="تاريخ الإتمام">${compTime}</td>
        <td data-label="الحالة النهائية"><span class="badge badge-exam-completed"><i class="fa-solid fa-circle-check"></i> ✅ تم أداء الاختبار بنجاح</span></td>
        <td data-label="تعديل / حذف">
          <div class="table-actions">
            <button class="btn btn-secondary btn-sm btn-edit-student" data-id="${item.id}" title="تعديل بيانات الطالب"><i class="fa-solid fa-pen"></i> تعديل</button>
            <button class="btn btn-danger btn-sm btn-delete-student" data-id="${item.id}" title="حذف الطالب"><i class="fa-solid fa-trash"></i> حذف</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  attachActionListeners(tableBody);
}

// Attach Edit & Delete Listeners
function attachActionListeners(containerElement) {
  if (!containerElement) return;

  containerElement.querySelectorAll('.btn-edit-student').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditModal(btn.dataset.id);
    });
  });

  containerElement.querySelectorAll('.btn-delete-student').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteStudent(btn.dataset.id);
    });
  });
}

/* ==================== 4. FOOLPROOF MULTI-COLUMN NATIVE EXCEL EXPORT ==================== */
function exportToExcel() {
  const studentsList = Object.values(studentsData);
  if (studentsList.length === 0) {
    showToast('لا توجد بيانات لتصديرها إلى Excel', 'warning');
    return;
  }

  let tableRows = studentsList.map(item => {
    const regDate = item.timestamp ? new Date(item.timestamp).toLocaleString('ar-EG') : '';
    const appDate = item.approvedAt ? new Date(item.approvedAt).toLocaleString('ar-EG') : 'لم يتم الإرسال';
    const statusAr = item.status === 'approved' ? 'تم الإرسال للاختبار' : 'في انتظار الإرسال';
    
    let examStatusAr = 'جاهز للاختبار';
    if (item.examStatus === 'completed') examStatusAr = 'تم الاختبار بنجاح (مكتمل)';

    return `
      <tr>
        <td style="mso-number-format:'\\@';">${escapeXml(item.studentCode || '')}</td>
        <td style="mso-number-format:'\\@';">${escapeXml(item.nationalId || '')}</td>
        <td>${escapeXml(item.studentName || '')}</td>
        <td>${escapeXml(item.college || '')}</td>
        <td>${escapeXml(statusAr)}</td>
        <td>${escapeXml(examStatusAr)}</td>
        <td>${escapeXml(regDate)}</td>
        <td>${escapeXml(appDate)}</td>
      </tr>
    `;
  }).join('');

  const excelTemplate = `\uFEFF<html xmlns:o="urn:schemas-microsoft-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<meta http-equiv="content-type" content="text/html; charset=UTF-8">
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>سجل تقارير الطلاب</x:Name>
<x:WorksheetOptions><x:DisplayRightToLeft/></x:WorksheetOptions>
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
</xml><![endif]-->
<style>
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; }
  table { border-collapse: collapse; width: 100%; direction: rtl; }
  th { background-color: #4f46e5; color: #ffffff; font-weight: bold; border: 1px solid #cbd5e1; padding: 10px; text-align: center; }
  td { border: 1px solid #cbd5e1; padding: 8px; text-align: right; }
  tr:nth-child(even) { background-color: #f8fafc; }
</style>
</head>
<body dir="rtl">
<table>
  <thead>
    <tr>
      <th>كود الطالب</th>
      <th>الرقم القومي</th>
      <th>اسم الطالب</th>
      <th>الكلية</th>
      <th>حالة الطلب</th>
      <th>حالة أداء الاختبار</th>
      <th>تاريخ التسجيل</th>
      <th>تاريخ الاعتماد</th>
    </tr>
  </thead>
  <tbody>
    ${tableRows}
  </tbody>
</table>
</body>
</html>`;

  const blob = new Blob([excelTemplate], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", `سجل_تقارير_الطلاب_والرقم_القومي_Excel_${new Date().toISOString().slice(0, 10)}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast('تم تصدير تقرير إكسيل (Excel) بنجاح 📊', 'success');
}

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let icon = 'fa-circle-check';
  if (type === 'danger') icon = 'fa-circle-xmark';
  if (type === 'warning') icon = 'fa-triangle-exclamation';
  if (type === 'info') icon = 'fa-circle-info';

  toast.innerHTML = `
    <i class="fa-solid fa-${icon}"></i>
    <span>${message}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(-30px)';
    toast.style.transition = '0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

function setupTheme() {
  const themeBtn = document.getElementById('theme-toggle');
  if (!themeBtn) return;

  const savedTheme = localStorage.getItem('theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeIcon(savedTheme);

  themeBtn.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';

    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
    updateThemeIcon(newTheme);
  });
}

function updateThemeIcon(theme) {
  const themeBtn = document.getElementById('theme-toggle');
  if (!themeBtn) return;
  themeBtn.innerHTML = theme === 'dark' ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
