@extends('admin.im.layout')
@section('title', '登录')
@section('fullpage', '1')
@section('content')
<div class="im-login-wrap">
    <div class="im-login-card">
        <div class="im-login-brand">
            <span class="im-brand-mark">Z</span>
            <div>
                <div class="im-login-name">ZXChat 管理后台</div>
                <div class="im-login-sub">即时通讯 · 运营管理面板</div>
            </div>
        </div>
        @if ($errors->any())
            <div class="im-alert im-alert-err">{{ $errors->first() }}</div>
        @endif
        <form method="post" action="/im-admin/login">
            @csrf
            <label class="im-login-label" for="username">管理员账号</label>
            <input class="im-login-input" id="username" type="text" name="username" value="{{ old('username') }}" autofocus autocomplete="username" placeholder="账号">
            <label class="im-login-label" for="password">登录密码</label>
            <input class="im-login-input" id="password" type="password" name="password" autocomplete="current-password" placeholder="密码">
            <button class="im-login-btn" type="submit">登录</button>
        </form>
        <p class="im-login-tip">默认管理员：admin / zxchat123（可在「用户与权限」里改密码）</p>
    </div>
</div>
@endsection
