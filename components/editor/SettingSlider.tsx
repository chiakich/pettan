'use client'

import { Box, Flex, Slider, Text } from '@chakra-ui/react'

const SettingSlider = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  onChangeEnd,
  format,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange?: (value: number) => void
  onChangeEnd?: (value: number) => void
  format?: (value: number) => string
}) => (
  <Box>
    <Flex justify="space-between" mb={1}>
      <Text textStyle="supporting">{label}</Text>
      <Text textStyle="supporting" color="mutedForeground">
        {format ? format(value) : value}
      </Text>
    </Flex>
    <Slider.Root
      size="sm"
      min={min}
      max={max}
      step={step}
      value={[value]}
      onValueChange={(d) => onChange?.(d.value[0])}
      onValueChangeEnd={(d) => onChangeEnd?.(d.value[0])}
    >
      <Slider.Control>
        <Slider.Track>
          <Slider.Range />
        </Slider.Track>
        <Slider.Thumbs />
      </Slider.Control>
    </Slider.Root>
  </Box>
)

export default SettingSlider
