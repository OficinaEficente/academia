const course = {
  checkoutUrl: '',
  atendeiaFormKey: '',
  presentationUrl: '',
};

const enrollment = document.querySelector('#enrollment');
const enrollButton = document.querySelector('[data-enroll]');
const enrollmentStatus = document.querySelector('#enrollment-status');
const formHost = document.querySelector('#form-host');
const presentation = document.querySelector('#apresentacao');

if (course.presentationUrl) {
  presentation.querySelector('iframe').src = course.presentationUrl;
  presentation.hidden = false;
}

if (course.checkoutUrl && course.atendeiaFormKey) {
  enrollButton.href = course.checkoutUrl;
  enrollButton.hidden = false;
  enrollmentStatus.hidden = true;

  enrollButton.addEventListener('click', event => {
    if (typeof enrollment.showModal !== 'function') return;

    event.preventDefault();
    enrollment.showModal();
    document.body.classList.add('modal-open');

    if (formHost.querySelector('script')) return;

    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = 'Carregando formulário…';

    const script = document.createElement('script');
    script.src = 'https://atendeia.riodelaplatamkt.com.br/atendeia-form.js?v=20260925-4';
    script.dataset.formKey = course.atendeiaFormKey;
    script.async = true;
    script.addEventListener('load', () => status.remove());
    script.addEventListener('error', () => {
      script.remove();
      status.textContent = 'O formulário está indisponível. Feche esta janela e tente novamente.';
    });

    formHost.replaceChildren(status, script);
  });

  enrollment.querySelector('.modal-close').addEventListener('click', () => enrollment.close());
  enrollment.addEventListener('close', () => {
    document.body.classList.remove('modal-open');
    enrollButton.focus();
  });
}
