@extends('admin.im.layout')
@section('title', '配置中心')
@section('content')
<div class="im-head">
    <div>
        <h1 class="im-title">IM 配置中心</h1>
        <p class="im-sub">保存后写入 <span class="im-mono">im_config</span> 并即时下发 im-server（最长 10 秒生效）；所有改动写入操作日志。</p>
    </div>
</div>

<form method="post" action="/admin/im/config">
    @csrf
    <div class="im-config-grid">
        @foreach ($catalog as $groupKey => $group)
            <section class="im-card">
                <div class="im-card-head"><h2 class="im-card-title">{{ $group['title'] }}</h2></div>
                <div class="im-card-pad">
                    @if (!empty($group['desc']))
                        <p class="im-card-desc">{{ $group['desc'] }}</p>
                    @endif
                    @foreach ($group['items'] as $key => $meta)
                        @php
                            [$label, $type, $hint] = $meta;
                            $value = $saved[$key] ?? null;
                            $inputId = 'cfg-' . str_replace('.', '-', $key);
                        @endphp
                        <div class="im-config-item">
                            <div class="im-config-meta">
                                <label class="im-config-label" for="{{ $inputId }}">{{ $label }}</label>
                                <div class="im-config-hint"><span class="im-mono">{{ $key }}</span>@if ($hint) · {{ $hint }}@endif</div>
                            </div>
                            <div class="im-config-ctrl">
                                @if ($type === 'bool')
                                    @php $checked = $value === null ? true : (string)$value === '1'; @endphp
                                    <input type="hidden" name="cfg[{{ $key }}]" value="0">
                                    <label class="im-switch">
                                        <input id="{{ $inputId }}" type="checkbox" name="cfg[{{ $key }}]" value="1" @checked($checked)>
                                        <span class="im-switch-track"></span>
                                    </label>
                                @elseif (str_starts_with($type, 'enum:'))
                                    @php $opts = explode(',', substr($type, 5)); @endphp
                                    <select id="{{ $inputId }}" class="im-select" name="cfg[{{ $key }}]">
                                        @foreach ($opts as $opt)
                                            <option value="{{ $opt }}" @selected((string)($value ?? ($opts[0] ?? '')) === $opt)>{{ $opt }}</option>
                                        @endforeach
                                    </select>
                                @else
                                    <input id="{{ $inputId }}" class="im-input im-input-num {{ str_starts_with($type, 'int:') ? '' : 'im-input-url' }}"
                                           type="{{ str_starts_with($type, 'int:') ? 'number' : 'text' }}"
                                           name="cfg[{{ $key }}]" value="{{ $value ?? '' }}">
                                @endif
                            </div>
                        </div>
                    @endforeach
                </div>
            </section>
        @endforeach
    </div>
    <div class="im-config-actions">
        <span class="im-dim">修改后点右侧保存；未改动的项不会触发下发</span>
        <button class="im-btn im-btn-primary" type="submit">保存并下发</button>
    </div>
</form>
@endsection
