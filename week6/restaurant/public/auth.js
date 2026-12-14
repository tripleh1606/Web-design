/* Client helpers improve the form; the server always checks CSRF and CAPTCHA. */
document.querySelectorAll('form[data-resend-wait]').forEach(form => {
  const email = form.elements.email;
  const original = email.value.trim();
  const button = form.querySelector('button[type="submit"]');
  const label = button.querySelector('[data-resend-label]');
  const ready = label.textContent;
  const deadline = Date.now() + Number(form.dataset.resendWait) * 1000;
  let timer;
  function update() {
    clearTimeout(timer);
    const seconds = Math.ceil((deadline - Date.now()) / 1000);
    button.disabled = seconds > 0 && email.value.trim() === original;
    label.textContent = button.disabled ? `Gửi lại sau ${seconds} giây` : ready;
    if (button.disabled) timer = setTimeout(update, 1000);
  }
  email.addEventListener('input', update);
  window.addEventListener('pageshow', update);
  update();
});

document.querySelectorAll('[data-password-toggle]').forEach(button => {
  const input = document.getElementById(button.getAttribute('aria-controls'));
  if (!input) return;
  const label = button.getAttribute('aria-label');
  button.hidden = false;
  button.addEventListener('click', () => {
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    button.textContent = visible ? 'Ẩn' : 'Hiện';
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', visible ? label.replace('Hiện', 'Ẩn') : label);
  });
});

document.querySelectorAll('form[data-captcha-v2]').forEach(form => {
  form.addEventListener('submit', event => {
    const message = form.querySelector('[data-captcha-message]');
    const proof = form.querySelector('[name="g-recaptcha-response"]');
    if (!proof?.value.trim()) {
      event.preventDefault();
      if (message) message.textContent = 'Vui lòng hoàn thành ô xác minh reCAPTCHA rồi thử lại.';
    }
  });
});
