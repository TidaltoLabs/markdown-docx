local map_path = os.getenv("MD_DOCX_MEDIA_MAP") or os.getenv("MORPHDOC_DOCX_MEDIA_MAP")
local structure_plan_path =
  os.getenv("MD_DOCX_STRUCTURE_PLAN") or os.getenv("MORPHDOC_DOCX_STRUCTURE_PLAN")
local html_mode = os.getenv("MD_DOCX_HTML_MODE") or "auto"
local snapshot_fence_class = os.getenv("MD_DOCX_HTML_SNAPSHOT_CLASS") or "md-docx-html-snapshot"

if map_path == nil or map_path == "" then
  error("DOCX media map path is missing")
end
if structure_plan_path == nil or structure_plan_path == "" then
  error("DOCX structure plan path is missing")
end

local function read_json(path, description)
  local file, open_error = io.open(path, "rb")
  if file == nil then
    error(
      description .. " cannot be opened: " .. tostring(open_error)
    )
  end
  local content = file:read("*a")
  file:close()
  return pandoc.json.decode(content, false)
end

local media_map = read_json(map_path, "DOCX media map")
media_map.html = media_map.html or {}
local structure_plan =
  read_json(structure_plan_path, "DOCX structure plan")
local counters = {
  image = 0,
  mermaid = 0,
  echarts = 0,
  html = 0
}

local function contains_class(classes, expected)
  for _, class_name in ipairs(classes) do
    if class_name == expected then
      return true
    end
  end
  return false
end

local function next_media(kind)
  counters[kind] = counters[kind] + 1
  local media = media_map[kind][counters[kind]]
  if media == nil then
    error(
      "DOCX media map does not contain "
        .. kind
        .. " #"
        .. tostring(counters[kind])
    )
  end
  return media
end

local function media_image(media)
  return pandoc.Image(
    pandoc.Inlines { pandoc.Str(media.alt_text) },
    media.path,
    media.binding,
    {
      width = media.width,
      height = media.height
    }
  )
end

local function replace_image(image)
  local media = next_media("image")
  image.src = media.path
  image.caption = pandoc.Inlines { pandoc.Str(media.alt_text) }
  image.title = media.binding
  image.attributes.width = media.width
  image.attributes.height = media.height
  return image
end

local function replace_code_block(block)
  local kind
  if contains_class(block.classes, "mermaid") then
    kind = "mermaid"
  elseif contains_class(block.classes, "echarts") then
    kind = "echarts"
  elseif html_mode ~= "raw-text" and contains_class(block.classes, snapshot_fence_class) then
    kind = "html"
  else
    return block
  end

  local media = next_media(kind)
  local image = media_image(media)
  if media.caption ~= nil and media.caption ~= "" then
    return pandoc.Figure(
      { pandoc.Plain { image } },
      pandoc.Caption {
        pandoc.Plain { pandoc.Str(media.caption) }
      }
    )
  end
  return pandoc.Para { image }
end

local function preserve_raw_html_as_text(inline)
  if inline.format == "html" then
    return pandoc.Str(inline.text)
  end
  return inline
end

local function preserve_raw_html_block_as_text(block)
  if block.format == "html" then
    return pandoc.Para { pandoc.Str(block.text) }
  end
  return block
end

local function replace_table_breaks(table_block)
  return table_block:walk {
    RawInline = function(inline)
      if inline.format ~= "html" then
        return inline
      end
      local normalized = string.lower(inline.text)
      if normalized == "<br>"
        or normalized == "<br/>"
        or normalized == "<br />" then
        return pandoc.LineBreak()
      end
      return inline
    end
  }
end

-- 仅放行安全协议链接，避免 RawInline <a> 将危险 URI 写入 DOCX 关系表
local function extract_safe_href(attrs)
  if attrs == nil or attrs == "" then
    return nil
  end
  local href = attrs:match('href%s*=%s*"([^"]*)"')
    or attrs:match("href%s*=%s*'([^']*)'")
    or attrs:match("href%s*=%s*([^%s>]+)")
  if href == nil or href == "" then
    return nil
  end
  local lower = string.lower(href)
  if lower:match("^https?://")
    or lower:match("^mailto:")
    or lower:match("^#") then
    return href
  end
  return nil
end

local function parse_inline_html_tag(text)
  local trimmed = text:match("^%s*(.-)%s*$") or ""
  local is_close, tag, attrs = trimmed:match("^<(%/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>$")
  if tag == nil then
    return nil
  end
  local lower_tag = string.lower(tag)
  local self_closing = attrs:match("/%s*$") ~= nil
  return {
    tag = lower_tag,
    is_close = (is_close == "/"),
    self_closing = self_closing,
    attrs = attrs
  }
end

local function inlines_to_plain_text(inlines)
  return pandoc.utils.stringify(inlines)
end

-- 将成对行内 HTML 标签（sub/sup/kbd/mark/strong/em/del/u/a/span 等）递归转换为原生 Pandoc 行内节点
local function convert_inline_html_sequence(inlines)
  local result = pandoc.Inlines {}
  local index = 1
  local count = #inlines

  while index <= count do
    local item = inlines[index]
    if item.t == "RawInline" and item.format == "html" then
      local parsed = parse_inline_html_tag(item.text)
      if parsed == nil then
        -- 忽略无法识别的裸 HTML 片段，避免泄露原标签
        index = index + 1
      elseif parsed.tag == "br" then
        result:insert(pandoc.LineBreak())
        index = index + 1
      elseif parsed.tag == "wbr" then
        index = index + 1
      elseif parsed.tag == "hr" then
        result:insert(pandoc.Str("———"))
        index = index + 1
      elseif parsed.is_close or parsed.self_closing then
        -- 孤立闭合或未知自闭合行内标签直接忽略
        index = index + 1
      else
        local depth = 1
        local close_index = nil
        for cursor = index + 1, count do
          local candidate = inlines[cursor]
          if candidate.t == "RawInline" and candidate.format == "html" then
            local cand_parsed = parse_inline_html_tag(candidate.text)
            if cand_parsed ~= nil and cand_parsed.tag == parsed.tag and not cand_parsed.self_closing then
              if cand_parsed.is_close then
                depth = depth - 1
                if depth == 0 then
                  close_index = cursor
                  break
                end
              else
                depth = depth + 1
              end
            end
          end
        end

        if close_index == nil then
          -- 无对应闭合标签时丢弃裸开标签，保留后续可读正文
          index = index + 1
        else
          local inner_slice = pandoc.Inlines {}
          for cursor = index + 1, close_index - 1 do
            inner_slice:insert(inlines[cursor])
          end
          local converted_inner = convert_inline_html_sequence(inner_slice)
          local tag = parsed.tag
          if tag == "sub" then
            result:insert(pandoc.Subscript(converted_inner))
          elseif tag == "sup" then
            result:insert(pandoc.Superscript(converted_inner))
          elseif tag == "strong" or tag == "b" then
            result:insert(pandoc.Strong(converted_inner))
          elseif tag == "em" or tag == "i" then
            result:insert(pandoc.Emph(converted_inner))
          elseif tag == "del" or tag == "s" or tag == "strike" then
            result:insert(pandoc.Strikeout(converted_inner))
          elseif tag == "u" or tag == "ins" then
            result:insert(pandoc.Underline(converted_inner))
          elseif tag == "code" or tag == "kbd" or tag == "samp" or tag == "var" then
            result:insert(pandoc.Code(inlines_to_plain_text(converted_inner)))
          elseif tag == "mark" then
            result:insert(pandoc.Span(converted_inner, pandoc.Attr("", { "mark" })))
          elseif tag == "a" then
            local href = extract_safe_href(parsed.attrs)
            if href ~= nil then
              result:insert(pandoc.Link(converted_inner, href))
            else
              result:extend(converted_inner)
            end
          else
            -- span/small/abbr/cite/font 等无害包装保留内部可编辑语义内容
            result:extend(converted_inner)
          end
          index = close_index + 1
        end
      end
    else
      result:insert(item)
      index = index + 1
    end
  end

  return result
end

-- 将 B 类可编辑语义 HTML 块（如 table、div align、ul/ol、h1-h6）解析为原生 Pandoc AST，
-- 同时将任何意外残留的 Image 降级为文本避免打乱 media_map.image 严格计数
local function convert_raw_html_block_to_native(block)
  if block.format ~= "html" then
    return block
  end
  local ok, parsed = pcall(pandoc.read, block.text, "html")
  if not ok or parsed == nil or parsed.blocks == nil then
    return pandoc.Null()
  end
  local cleaned = parsed.blocks:walk {
    Image = function(img)
      local alt = pandoc.utils.stringify(img.caption)
      if alt ~= nil and alt ~= "" then
        return pandoc.Str("[" .. alt .. "]")
      end
      return pandoc.Str("[图片]")
    end,
    RawInline = function(inline)
      if inline.format == "html" then
        local lower = string.lower(inline.text)
        if lower == "<br>" or lower == "<br/>" or lower == "<br />" then
          return pandoc.LineBreak()
        end
        return pandoc.Str("")
      end
      return inline
    end,
    RawBlock = function(raw)
      if raw.format == "html" then
        return {}
      end
      return raw
    end
  }
  return cleaned
end

local function normalize_task_list(list)
  for _, item in ipairs(list.content) do
    local block = item[1]
    if block ~= nil and (block.t == "Plain" or block.t == "Para") then
      local inlines = block.content
      local first = inlines[1]
      if first ~= nil and first.t == "Str" then
        local marker = string.lower(first.text)
        if marker == "[x]" then
          first.text = "☒"
        elseif marker == "[" then
          local second = inlines[2]
          local third = inlines[3]
          if second ~= nil and second.t == "Space"
            and third ~= nil and third.t == "Str"
            and third.text == "]" then
            first.text = "☐"
            inlines:remove(3)
            inlines:remove(2)
          end
        end
      end
    end
  end
  return list
end

local function append_inlines(target, value)
  target:extend(pandoc.Inlines(value))
end

local function structure_paragraph(block)
  local inlines = pandoc.Inlines {}
  for index, segment in ipairs(block.segments) do
    if index > 1 then
      if block.separator == "tab" then
        inlines:insert(
          pandoc.RawInline(
            "openxml",
            "<w:r><w:tab/></w:r>"
          )
        )
      else
        inlines:insert(pandoc.Space())
      end
    end
    append_inlines(inlines, segment)
  end
  local paragraph = pandoc.Para(inlines)
  if block.styleId == nil or block.styleId == "" then
    return paragraph
  end
  return pandoc.Div(
    { paragraph },
    pandoc.Attr("", {}, { ["custom-style"] = block.styleId })
  )
end

local function marker_paragraph(marker)
  return pandoc.Para { pandoc.Str(marker) }
end

local function structure_blocks(blocks)
  local result = pandoc.Blocks {}
  for _, block in ipairs(blocks) do
    if block.kind == "paragraph" then
      result:insert(structure_paragraph(block))
    elseif block.kind == "container" then
      local children = structure_blocks(block.blocks)
      result:insert(marker_paragraph(block.startMarker))
      result:extend(children)
      result:insert(marker_paragraph(block.endMarker))
    elseif block.kind == "section-break" then
      result:insert(marker_paragraph(block.marker))
    else
      error("Unsupported DOCX structure block: " .. tostring(block.kind))
    end
  end
  return result
end

local function suppress_first_body_heading(blocks)
  for index, block in ipairs(blocks) do
    if block.t == "Header" and block.level == 1 then
      blocks:remove(index)
      return
    end
  end
end

local function validate_counts()
  for _, kind in ipairs({ "image", "mermaid", "echarts", "html" }) do
    if counters[kind] ~= #media_map[kind] then
      error(
        "DOCX media map contains unused "
          .. kind
          .. " resources: consumed "
          .. tostring(counters[kind])
          .. " of "
          .. tostring(#media_map[kind])
      )
    end
  end
end

return {
  Pandoc = function(document)
    local transformed = document:walk {
      Table = replace_table_breaks
    }
    if html_mode == "raw-text" then
      transformed = transformed:walk {
        Image = replace_image,
        CodeBlock = replace_code_block,
        RawInline = preserve_raw_html_as_text,
        RawBlock = preserve_raw_html_block_as_text,
        BulletList = normalize_task_list
      }
    else
      -- 第一步：先替换受控图片、图表与快照代码块，避免 RawBlock 解析出的 HTML 表格混淆计数
      transformed = transformed:walk {
        Image = replace_image,
        CodeBlock = replace_code_block,
        BulletList = normalize_task_list
      }
      -- 第二步：将剩余 B 类语义 RawBlock("html") 转为原生 Pandoc AST，并防止残留图片消耗计数
      transformed = transformed:walk {
        RawBlock = convert_raw_html_block_to_native
      }
      -- 第三步：将正文、标题、表单元格与列表中的成对行内 HTML 转为原生 Word 行内语义节点
      transformed = transformed:walk {
        Inlines = convert_inline_html_sequence
      }
    end
    if structure_plan.titlePolicy.metadataTitle == "suppress" then
      transformed.meta.title = nil
    end
    if structure_plan.metadataPolicy.author == "suppress" then
      transformed.meta.author = nil
    end
    if structure_plan.titlePolicy.firstBodyHeading == "suppress" then
      suppress_first_body_heading(transformed.blocks)
    end
    local blocks = structure_blocks(structure_plan.prefix)
    blocks:extend(transformed.blocks)
    blocks:extend(structure_blocks(structure_plan.suffix))
    transformed.blocks = blocks
    validate_counts()
    return transformed
  end
}
