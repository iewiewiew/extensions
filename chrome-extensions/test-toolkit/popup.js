// 测试工具集：测试数据生成 + 计算器

// ========== 测试数据生成 ==========

const PROVINCE_CODES = [
  '11', '12', '13', '14', '15', '21', '22', '23', '31', '32',
  '33', '34', '35', '36', '37', '41', '42', '43', '44', '45',
  '46', '50', '51', '52', '53', '54', '61', '62', '63', '64', '65'
];

const PHONE_PREFIXES = ['130', '131', '132', '133', '134', '135', '136', '137', '138', '139',
  '150', '151', '152', '153', '155', '156', '157', '158', '159',
  '180', '181', '182', '183', '184', '185', '186', '187', '188', '189'];

const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴',
  '徐', '孙', '胡', '朱', '高', '林', '何', '郭', '马', '罗',
  '梁', '宋', '郑', '谢', '韩', '唐', '冯', '于', '董', '萧'];

const GIVEN_NAMES = ['伟', '芳', '娜', '秀英', '敏', '静', '丽', '强', '磊', '军',
  '洋', '勇', '艳', '杰', '娟', '涛', '明', '超', '秀兰', '霞',
  '平', '刚', '桂英', '建华', '文', '华', '红', '建国', '建军', '志强'];

const ADDRESS_PREFIXES = ['北京市', '上海市', '广州市', '深圳市', '杭州市', '成都市', '武汉市', '西安市', '南京市', '重庆市'];
const ADDRESS_STREETS = ['中山路', '解放路', '人民路', '建设路', '和平路', '胜利路', '光明路', '新华路', '文化路', '科技路'];
const ADDRESS_NUMBERS = ['1号', '2号', '3号', '5号', '10号', '15号', '20号', '25号', '30号', '50号'];

const EMAIL_DOMAINS = ['gmail.com', 'qq.com', '163.com', '126.com', 'sina.com', 'hotmail.com', 'outlook.com', 'foxmail.com', 'yahoo.com', 'sohu.com'];

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomString(length, charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return result;
}

function calculateIdCardChecksum(idCard17) {
  const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const checkCodes = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    sum += parseInt(idCard17[i]) * weights[i];
  }
  return checkCodes[sum % 11];
}

function generateIdCard() {
  const province = PROVINCE_CODES[randomInt(0, PROVINCE_CODES.length - 1)];
  const city = String(randomInt(1, 99)).padStart(2, '0');
  const district = String(randomInt(1, 99)).padStart(2, '0');
  const year = randomInt(1970, 2000);
  const month = String(randomInt(1, 12)).padStart(2, '0');
  const day = String(randomInt(1, 28)).padStart(2, '0');
  const birthDate = `${year}${month}${day}`;
  const sequence = String(randomInt(1, 999)).padStart(3, '0');
  const idCard17 = `${province}${city}${district}${birthDate}${sequence}`;
  return idCard17 + calculateIdCardChecksum(idCard17);
}

function generatePhone() {
  const prefix = PHONE_PREFIXES[randomInt(0, PHONE_PREFIXES.length - 1)];
  const suffix = String(randomInt(10000000, 99999999));
  return `${prefix}${suffix}`;
}

function generateEmail() {
  const username = randomString(randomInt(5, 12), 'abcdefghijklmnopqrstuvwxyz0123456789');
  const domain = EMAIL_DOMAINS[randomInt(0, EMAIL_DOMAINS.length - 1)];
  return `${username}@${domain}`;
}

function generateName() {
  const surname = SURNAMES[randomInt(0, SURNAMES.length - 1)];
  const givenNameLength = randomInt(1, 2);
  let givenName = '';
  for (let i = 0; i < givenNameLength; i++) {
    givenName += GIVEN_NAMES[randomInt(0, GIVEN_NAMES.length - 1)];
  }
  return surname + givenName;
}

function generateBankCard() {
  const prefixes = ['622202', '622848', '622700', '621700', '622150', '622155', '622156', '622157', '622158', '622159'];
  const prefix = prefixes[randomInt(0, prefixes.length - 1)];
  let cardNumber = prefix;
  for (let i = 0; i < 15 - prefix.length; i++) {
    cardNumber += randomInt(0, 9);
  }
  let sum = 0;
  let isEven = false;
  for (let i = cardNumber.length - 1; i >= 0; i--) {
    let digit = parseInt(cardNumber[i]);
    if (isEven) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    isEven = !isEven;
  }
  return cardNumber + ((10 - (sum % 10)) % 10);
}

function generateAddress() {
  const prefix = ADDRESS_PREFIXES[randomInt(0, ADDRESS_PREFIXES.length - 1)];
  const street = ADDRESS_STREETS[randomInt(0, ADDRESS_STREETS.length - 1)];
  const number = ADDRESS_NUMBERS[randomInt(0, ADDRESS_NUMBERS.length - 1)];
  return `${prefix}${street}${number}`;
}

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function generateDateTime() {
  const year = randomInt(2020, 2024);
  const month = String(randomInt(1, 12)).padStart(2, '0');
  const day = String(randomInt(1, 28)).padStart(2, '0');
  const hour = String(randomInt(0, 23)).padStart(2, '0');
  const minute = String(randomInt(0, 59)).padStart(2, '0');
  const second = String(randomInt(0, 59)).padStart(2, '0');
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

function generateRandomString() {
  return randomString(randomInt(8, 16));
}

const generators = {
  idCard: generateIdCard,
  phone: generatePhone,
  email: generateEmail,
  name: generateName,
  bankCard: generateBankCard,
  address: generateAddress,
  uuid: generateUUID,
  datetime: generateDateTime,
  randomString: generateRandomString
};

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    document.body.appendChild(textArea);
    textArea.select();
    try {
      document.execCommand('copy');
      document.body.removeChild(textArea);
      return true;
    } catch (e) {
      document.body.removeChild(textArea);
      return false;
    }
  }
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  document.body.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => document.body.removeChild(toast), 300);
  }, 2000);
}

function initDataGenerator() {
  document.querySelectorAll('.btn-generate').forEach(button => {
    button.addEventListener('click', function () {
      const type = this.getAttribute('data-type');
      const input = document.getElementById(type);
      if (generators[type]) {
        input.value = generators[type]();
      }
    });
  });

  document.querySelectorAll('.btn-copy').forEach(button => {
    button.addEventListener('click', async function () {
      const targetId = this.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (input && input.value) {
        const success = await copyToClipboard(input.value);
        showToast(success ? '已复制到剪贴板' : '复制失败');
      }
    });
  });

  document.querySelector('.btn-generate-all').addEventListener('click', function () {
    Object.keys(generators).forEach(type => {
      const input = document.getElementById(type);
      if (input && generators[type]) {
        input.value = generators[type]();
      }
    });
    showToast('已生成全部数据');
  });

  document.querySelectorAll('input[readonly]').forEach(input => {
    input.addEventListener('click', function () {
      this.select();
    });
  });
}

// ========== Tab 切换 ==========

function initTabs() {
  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.tab-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', function () {
      const target = this.getAttribute('data-tab');

      tabs.forEach(t => {
        t.classList.toggle('active', t === this);
        t.setAttribute('aria-selected', t === this ? 'true' : 'false');
      });

      panels.forEach(panel => {
        const isActive = panel.id === `panel-${target}`;
        panel.classList.toggle('active', isActive);
        panel.hidden = !isActive;
      });
    });
  });
}

// ========== 计算器 ==========

const OP_LABELS = { '+': '+', '-': '−', '*': '×', '/': '÷' };

function createCalculator() {
  let displayValue = '0';
  let firstOperand = null;
  let operator = null;
  let waitingForSecond = false;

  const expressionEl = document.getElementById('calcExpression');
  const resultEl = document.getElementById('calcResult');

  function formatNumber(num) {
    if (!isFinite(num)) return 'Error';
    const str = String(num);
    if (str.length > 12) {
      return Number(num).toPrecision(10).replace(/\.?0+$/, '');
    }
    return str;
  }

  function updateDisplay() {
    resultEl.textContent = displayValue;
    if (firstOperand !== null && operator) {
      const second = waitingForSecond ? '' : displayValue;
      expressionEl.textContent = `${formatNumber(firstOperand)} ${OP_LABELS[operator]} ${second}`;
    } else {
      expressionEl.textContent = '';
    }

    document.querySelectorAll('.calc-op').forEach(btn => {
      const isActive = waitingForSecond && operator === btn.getAttribute('data-value');
      btn.classList.toggle('active-op', isActive);
    });
  }

  function inputDigit(digit) {
    if (waitingForSecond) {
      displayValue = digit;
      waitingForSecond = false;
    } else {
      displayValue = displayValue === '0' ? digit : displayValue + digit;
    }
    updateDisplay();
  }

  function inputDecimal() {
    if (waitingForSecond) {
      displayValue = '0.';
      waitingForSecond = false;
    } else if (!displayValue.includes('.')) {
      displayValue += '.';
    }
    updateDisplay();
  }

  function clear() {
    displayValue = '0';
    firstOperand = null;
    operator = null;
    waitingForSecond = false;
    updateDisplay();
  }

  function negate() {
    if (displayValue === '0' || displayValue === 'Error') return;
    displayValue = displayValue.startsWith('-')
      ? displayValue.slice(1)
      : '-' + displayValue;
    updateDisplay();
  }

  function percent() {
    const value = parseFloat(displayValue);
    if (isNaN(value)) return;
    displayValue = formatNumber(value / 100);
    updateDisplay();
  }

  function calculate(a, b, op) {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? NaN : a / b;
      default: return b;
    }
  }

  function inputOperator(nextOp) {
    const inputValue = parseFloat(displayValue);

    if (firstOperand === null) {
      firstOperand = inputValue;
    } else if (operator && !waitingForSecond) {
      const result = calculate(firstOperand, inputValue, operator);
      displayValue = formatNumber(result);
      firstOperand = isNaN(result) ? null : result;
    }

    waitingForSecond = true;
    operator = nextOp;
    updateDisplay();
  }

  function equals() {
    if (operator === null || firstOperand === null) return;
    const inputValue = parseFloat(displayValue);
    const result = calculate(firstOperand, inputValue, operator);
    expressionEl.textContent = `${formatNumber(firstOperand)} ${OP_LABELS[operator]} ${formatNumber(inputValue)} =`;
    displayValue = formatNumber(result);
    firstOperand = null;
    operator = null;
    waitingForSecond = true;
    resultEl.textContent = displayValue;
    document.querySelectorAll('.calc-op').forEach(btn => btn.classList.remove('active-op'));
  }

  document.querySelectorAll('.calc-btn').forEach(btn => {
    btn.addEventListener('click', function () {
      const action = this.getAttribute('data-action');
      switch (action) {
        case 'digit':
          inputDigit(this.getAttribute('data-value'));
          break;
        case 'decimal':
          inputDecimal();
          break;
        case 'clear':
          clear();
          break;
        case 'negate':
          negate();
          break;
        case 'percent':
          percent();
          break;
        case 'operator':
          inputOperator(this.getAttribute('data-value'));
          break;
        case 'equals':
          equals();
          break;
      }
    });
  });

  updateDisplay();
}

// ========== 初始化 ==========

document.addEventListener('DOMContentLoaded', function () {
  initTabs();
  initDataGenerator();
  createCalculator();
});
