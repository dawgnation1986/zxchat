@extends('admin.im.layout')
@section('title', '文件')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">文件与过期清理</h1>
        <p class="im-sub">来源 <span class="im-mono">im_files</span> · 有效期由「配置中心 → 文件与有效期」控制（默认 3 天，到期不可下载）</p>
    </div>
    <form method="post" action="/admin/im/files/cleanup">
        @csrf
        <button class="im-btn im-btn-primary" type="submit">立即执行过期清理</button>
    </form>
</div>

<div class="im-grid im-grid-4">
    @forelse ($byScene as $scene => $st)
        <div class="im-card im-stat">
            <div class="im-stat-label">{{ ['assistant' => '文件传输助手', 'group' => '群文件', 'dm' => '私聊文件', 'moment' => '朋友圈图片'][$scene] ?? $scene }}</div>
            <div class="im-stat-value">{{ (int)$st->c }}</div>
            <div class="im-stat-hint">{{ number_format(((int)$st->bytes) / 1048576, 2) }} MB · 已过期 {{ (int)$st->expired }}</div>
        </div>
    @empty
        <div class="im-card im-stat"><div class="im-stat-label">暂无文件</div><div class="im-stat-value">0</div></div>
    @endforelse
</div>

<div class="im-toolbar">
    <div class="im-tabs-pill">
        <a class="{{ $scene === '' ? 'active' : '' }}" href="/admin/im/files">全部</a>
        <a class="{{ $scene === 'assistant' ? 'active' : '' }}" href="/admin/im/files?scene=assistant">文件助手</a>
        <a class="{{ $scene === 'group' ? 'active' : '' }}" href="/admin/im/files?scene=group">群文件</a>
        <a class="{{ $scene === 'dm' ? 'active' : '' }}" href="/admin/im/files?scene=dm">私聊文件</a>
        <a class="{{ $scene === 'moment' ? 'active' : '' }}" href="/admin/im/files?scene=moment">朋友圈</a>
    </div>
</div>

<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>场景</th><th>文件名</th><th>大小</th><th>上传者</th><th>创建时间</th><th>有效期至</th><th>状态</th></tr></thead>
        <tbody>
        @forelse ($rows as $f)
            <tr>
                <td class="im-mono">#{{ $f->id }}</td>
                <td><span class="im-badge im-badge-muted">{{ ['assistant' => '文件助手', 'group' => '群文件', 'dm' => '私聊', 'moment' => '朋友圈'][$f->scene] ?? $f->scene }}</span></td>
                <td class="im-ellipsis" title="{{ $f->name }}">{{ $f->name }}<span class="im-dim im-mono"> .{{ $f->ext }}</span></td>
                <td>{{ number_format($f->size / 1024, 1) }} KB</td>
                <td>{{ $f->nickname ?: $f->username }}<span class="im-dim im-mono"> #{{ $f->uploader_id }}</span></td>
                <td class="im-dim im-nowrap">{{ $f->created_at }}</td>
                <td class="im-dim im-nowrap">{{ $f->expires_at ?: '永久' }}</td>
                <td>
                    @if ($f->expired_at)
                        <span class="im-badge im-badge-danger">已过期</span>
                    @else
                        <span class="im-badge im-badge-ok">有效</span>
                    @endif
                    @if ($f->path === '')
                        <span class="im-dim">已删磁盘</span>
                    @endif
                </td>
            </tr>
        @empty
            <tr><td colspan="8"><div class="im-empty">暂无文件</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
