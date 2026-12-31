@extends('admin.im.layout')
@section('title', '群聊 · ' . $group->name)
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">{{ $group->name }}</h1>
        <p class="im-sub">群 #{{ $group->id }} · 群主 {{ $group->owner_nickname ?: '—' }}（{{ $group->owner_username ?: '—' }}）· 创建于 {{ $group->created_at }}</p>
    </div>
    <div class="im-actions">
        <a class="im-btn im-btn-ghost" href="/admin/im/groups">← 返回列表</a>
    </div>
</div>

<div class="im-grid im-grid-3">
    <div class="im-card im-card-pad">
        <dl class="im-kv">
            <dt>状态</dt>
            <dd>@if ((int)$group->status === 1)<span class="im-badge im-badge-ok">正常</span>@else<span class="im-badge im-badge-muted">已解散</span>@endif</dd>
            <dt>入群方式</dt><dd>{{ ['自由加入', '需审批', '仅邀请'][(int)$group->join_mode] ?? '自由加入' }}</dd>
            <dt>全员禁言</dt><dd>{{ (int)$group->muted_all === 1 ? '开启中' : '未开启' }}</dd>
            <dt>人数上限</dt><dd>{{ $group->max_members }}</dd>
            <dt>成员数</dt><dd>{{ $members->where('status', 1)->count() }}</dd>
            <dt>单群附件额度</dt><dd>{{ (int)$group->file_quota_mb > 0 ? $group->file_quota_mb . ' MB' : '跟随全局' }}</dd>
            <dt>邀请码</dt><dd class="im-mono">{{ $group->invite_code }}</dd>
            <dt>群公告</dt><dd>{{ $group->notice ?: '（空）' }}</dd>
        </dl>
    </div>
    <div class="im-card im-card-pad">
        <h2 class="im-card-title">群操作</h2>
        <div class="im-form-row">
            <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                @csrf
                <input type="hidden" name="action" value="mute_all">
                <input type="hidden" name="muted_all" value="{{ (int)$group->muted_all === 1 ? 0 : 1 }}">
                <button class="im-btn im-btn-sm" type="submit">{{ (int)$group->muted_all === 1 ? '关闭全员禁言' : '开启全员禁言' }}</button>
            </form>
            <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                @csrf
                <input type="hidden" name="action" value="set_quota">
                <input class="im-input im-input-sm im-input-num" type="number" name="file_quota_mb" value="{{ (int)$group->file_quota_mb }}" min="0" max="200">
                <button class="im-btn im-btn-sm" type="submit">保存附件额度 (MB)</button>
            </form>
            @if ((int)$group->status === 1)
                <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                    @csrf
                    <input type="hidden" name="action" value="dissolve">
                    <button class="im-btn im-btn-sm im-btn-danger" type="submit">解散群聊</button>
                </form>
            @else
                <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                    @csrf
                    <input type="hidden" name="action" value="restore">
                    <button class="im-btn im-btn-sm" type="submit">恢复群聊</button>
                </form>
            @endif
        </div>
        <div class="im-section-title">按消息 ID 删除</div>
        <form class="im-form-row" method="post" action="/admin/im/groups/{{ $group->id }}/action">
            @csrf
            <input type="hidden" name="action" value="delete_message">
            <input class="im-input im-input-sm im-input-num" type="number" name="message_id" placeholder="消息 ID" required>
            <button class="im-btn im-btn-sm" type="submit">删除该消息</button>
        </form>
    </div>
    <div class="im-card im-card-pad">
        <h2 class="im-card-title">群文件（{{ $files->count() }}）</h2>
        @forelse ($files as $f)
            <div class="im-config-item">
                <div class="im-config-meta">
                    <div class="im-config-label">{{ $f->name }}</div>
                    <div class="im-config-hint">{{ number_format($f->size / 1024, 1) }} KB · {{ $f->expired_at ? '已过期' : '有效' }}@if ($f->expires_at) · 到期 {{ $f->expires_at }}@endif</div>
                </div>
            </div>
        @empty
            <p class="im-dim">暂无群文件</p>
        @endforelse
    </div>
</div>

<h2 class="im-section-title">成员（{{ $members->count() }}）</h2>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>用户</th><th>群角色</th><th>群昵称</th><th>状态</th><th>禁言至</th><th>操作</th></tr></thead>
        <tbody>
        @forelse ($members as $m)
            <tr>
                <td><span class="im-strong">{{ $m->nickname ?: $m->username }}</span><span class="im-dim im-mono"> #{{ $m->user_id }}</span></td>
                <td>
                    @if ((int)$m->role === 2)<span class="im-badge im-badge-info">群主</span>
                    @elseif ((int)$m->role === 1)<span class="im-badge im-badge-ok">管理员</span>
                    @else<span class="im-badge im-badge-muted">成员</span>@endif
                </td>
                <td>{{ $m->nickname ?: '—' }}</td>
                <td>@if ((int)$m->status === 2)<span class="im-badge im-badge-warn">待审批</span>@else 在群 @endif</td>
                <td class="im-dim">{{ $m->muted_until ?: '—' }}</td>
                <td class="im-nowrap">
                    @if ((int)$m->role < 2 && (int)$m->status === 1)
                        <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                            @csrf
                            <input type="hidden" name="action" value="mute_member">
                            <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                            <input class="im-input im-input-sm im-input-num" type="number" name="minutes" value="10" min="1" max="43200" title="禁言分钟数（0=解除）">
                            <button class="im-btn im-btn-sm" type="submit">禁言</button>
                        </form>
                        <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                            @csrf
                            <input type="hidden" name="action" value="kick">
                            <input type="hidden" name="user_id" value="{{ $m->user_id }}">
                            <button class="im-btn im-btn-sm im-btn-danger" type="submit">移出</button>
                        </form>
                    @endif
                </td>
            </tr>
        @empty
            <tr><td colspan="6"><div class="im-empty">暂无成员</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>

<h2 class="im-section-title">最近消息（40 条）</h2>
<div class="im-card im-table-wrap">
    <table class="im-table">
        <thead><tr><th>ID</th><th>发送者</th><th>类型</th><th>内容</th><th>时间</th><th>操作</th></tr></thead>
        <tbody>
        @forelse ($messages as $msg)
            <tr>
                <td class="im-mono">#{{ $msg->id }}</td>
                <td>{{ $msg->sender_nickname ?: ($msg->user_id ? '用户' . $msg->user_id : '系统') }}</td>
                <td><span class="im-badge im-badge-muted">{{ $msg->type }}</span></td>
                <td class="im-ellipsis" title="{{ $msg->content }}">{{ $msg->content ?: '[' . $msg->type . ']' }}</td>
                <td class="im-dim im-nowrap">{{ $msg->created_at }}</td>
                <td>
                    <form class="im-inline-form" method="post" action="/admin/im/groups/{{ $group->id }}/action">
                        @csrf
                        <input type="hidden" name="action" value="delete_message">
                        <input type="hidden" name="message_id" value="{{ $msg->id }}">
                        <button class="im-btn im-btn-sm" type="submit">删除</button>
                    </form>
                </td>
            </tr>
        @empty
            <tr><td colspan="6"><div class="im-empty">暂无消息</div></td></tr>
        @endforelse
        </tbody>
    </table>
</div>
@endsection
