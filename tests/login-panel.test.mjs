import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

async function loadLoginPanel() {
  const source = await readFile(new URL('../src/components/LoginPanel.jsx', import.meta.url), 'utf8');
  const compiled = await transformWithEsbuild(source, 'LoginPanel.jsx', { loader: 'jsx', format: 'cjs', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', target: 'es2022' });
  const module = { exports: {} };
  const require = id => {
    if (id === 'react') return React;
    if (id === '@phosphor-icons/react') return { DeviceMobile: () => null, EnvelopeSimple: () => null, Leaf: () => null };
    if (id === './Shared.jsx') return { Busy: ({ text }) => React.createElement('span', null, text) };
    throw new Error(`Unexpected dependency: ${id}`);
  };
  new Function('require', 'module', 'exports', 'React', compiled.code)(require, module, module.exports, React);
  return module.exports.LoginPanel;
}

const emailProps = {
  method: 'email',
  email: 'invalid-address',
  emailValid: false,
  code: '',
  emailAvailable: true,
  busy: '',
  seconds: 0,
  onMethodChange: () => {},
  onEmailChange: () => {},
  onCodeChange: () => {},
  onSendCode: () => {},
  onSubmit: () => {},
};

test('login panel presents only the email OTP flow', async () => {
  const LoginPanel = await loadLoginPanel();

  const emailMarkup = renderToStaticMarkup(React.createElement(LoginPanel, emailProps));
  assert.match(emailMarkup, /邮箱验证码登录/);
  assert.match(emailMarkup, /邮箱地址/);
  assert.match(emailMarkup, /验证码/);
  assert.match(emailMarkup, /发送验证码/);
  assert.match(emailMarkup, /验证并登录/);
  assert.match(emailMarkup, /autoComplete="one-time-code"/);
  assert.match(emailMarkup, /class="auth-secondary"[^>]*disabled=""[^>]*>发送验证码/);

  assert.doesNotMatch(emailMarkup, /手机号|短信/);
});

test('the resend controls wait for cooldown while a valid code can still be submitted', async () => {
  const LoginPanel = await loadLoginPanel();
  const markup = renderToStaticMarkup(React.createElement(LoginPanel, {
    ...emailProps,email:'test@example.com',emailValid:true,code:'123456',codeRequested:true,expiresSeconds:30,seconds:30,
  }));
  assert.match(markup,/30s 后重发/);
  assert.match(markup,/验证码剩余 30 秒有效/);
  assert.match(markup,/class="auth-primary">验证并登录/);
  assert.match(markup,/没收到验证码/);
  assert.match(markup,/<button type="button" disabled="">重新发送<\/button>/);
});

test('an expired code disables verification and enables explicit resend', async () => {
  const LoginPanel = await loadLoginPanel();
  const markup = renderToStaticMarkup(React.createElement(LoginPanel, {
    ...emailProps,email:'test@example.com',emailValid:true,code:'123456',codeRequested:true,expiresSeconds:0,seconds:0,
  }));
  assert.match(markup,/验证码已过期，请重新发送/);
  assert.match(markup,/class="auth-primary" disabled="">验证并登录/);
  assert.match(markup,/class="auth-secondary" type="button">重新发送/);
  assert.match(markup,/<button type="button">重新发送<\/button>/);
});
